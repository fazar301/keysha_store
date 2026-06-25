const express = require('express');
const router = express.Router();
const Mongoose = require('mongoose');

// Bring in Models & Utils
const Order = require('../../models/order');
const Cart = require('../../models/cart');
const Product = require('../../models/product');
const User = require('../../models/user');
const Address = require('../../models/address');
const auth = require('../../middleware/auth');
const mailgun = require('../../services/mailgun');
const store = require('../../utils/store');
const { ROLES, CART_ITEM_STATUS } = require('../../constants');
const midtransClient = require('midtrans-client');
const rajaOngkir = require('../../services/rajaongkir');

router.post('/add', auth, async (req, res) => {
  try {
    const cart = req.body.cartId;
    const total = req.body.total;
    const paymentMethod = req.body.paymentMethod || null;
    const shippingCost = req.body.shippingCost || 0;
    const discountAmount = req.body.discountAmount || 0;
    const shippingInfo = req.body.shippingInfo || null;
    const shippingAddress = req.body.shippingAddress || null;
    const saveAddress = req.body.saveAddress || false;
    const user = req.user._id;

    console.log('Creating order - cart:', cart, 'total:', total, 'paymentMethod:', paymentMethod, 'shipping:', shippingCost, 'discount:', discountAmount, 'shippingInfo:', shippingInfo, 'shippingAddress:', shippingAddress, 'saveAddress:', saveAddress, 'user:', user);

    // Jika user ingin menyimpan alamat, simpan ke Address collection
    if (saveAddress && shippingAddress) {
      try {
        // Set semua address lain menjadi non-default
        await Address.updateMany({ user }, { isDefault: false });

        // Buat address baru sebagai default
        const newAddress = new Address({
          user,
          address: shippingAddress.address || shippingAddress.addressLine || '',
          city: shippingAddress.cityId || '',
          state: shippingAddress.provinceId || '',
          country: shippingAddress.country || 'Indonesia',
          zipCode: shippingAddress.postalCode || '',
          districtId: shippingAddress.districtId || '',
          districtName: shippingAddress.districtName || '',
          isDefault: true
        });
        await newAddress.save();
        console.log('Address saved as default:', newAddress._id);
      } catch (addressError) {
        console.error('Error saving address:', addressError);
        // Jangan gagalkan order jika gagal save address
      }
    }

    const order = new Order({
      cart,
      user,
      total,
      discount: discountAmount || 0,
      shippingAddress: shippingAddress ? {
        fullName: shippingAddress.fullName || '',
        phone: shippingAddress.phone || '',
        email: shippingAddress.email || '',
        address: shippingAddress.address || shippingAddress.addressLine || '',
        cityId: shippingAddress.cityId || '',
        cityName: shippingAddress.cityName || '',
        provinceId: shippingAddress.provinceId || '',
        provinceName: shippingAddress.provinceName || '',
        districtId: shippingAddress.districtId || '',
        districtName: shippingAddress.districtName || '',
        postalCode: shippingAddress.postalCode || '',
        country: shippingAddress.country || 'Indonesia'
      } : undefined,
      shipping: shippingInfo ? {
        courier: shippingInfo.courier || '',
        service: shippingInfo.service || '',
        cost: shippingCost,
        airwayBill: '' // AWB akan diisi setelah label order dibuat
      } : undefined
    });

    const orderDoc = await order.save();
    console.log('Order saved:', orderDoc._id);

    const cartDoc = await Cart.findById(orderDoc.cart._id).populate({
      path: 'products.product',
      populate: {
        path: 'brand'
      }
    });

    if (!cartDoc) {
      console.error('Cart not found:', orderDoc.cart._id);
      return res.status(400).json({
        error: 'Cart not found. Please try again.'
      });
    }

    const newOrder = {
      _id: orderDoc._id,
      created: orderDoc.created,
      user: orderDoc.user,
      total: orderDoc.total,
      products: cartDoc.products
    };

    await mailgun.sendEmail(order.user.email, 'order-confirmation', newOrder);

    // If client requested Midtrans payment, create a Snap transaction
    if (paymentMethod === 'midtrans') {
      try {
        console.log('Creating Midtrans transaction...');
        const isProduction = process.env.NODE_ENV === 'production';
        const snap = new midtransClient.Snap({
          isProduction,
          serverKey: process.env.SERVER_KEY,
          clientKey: process.env.CLIENT_KEY
        });

        // Calculate product items
        const itemDetails = (cartDoc.products || []).map(p => ({
          id: p.product._id.toString(),
          price: Math.round(p.product.price || 0),
          quantity: p.quantity || 1,
          name: p.product.name || 'Item'
        }));

        // Add shipping as separate item if exists
        if (shippingCost > 0) {
          itemDetails.push({
            id: 'shipping',
            price: Math.round(shippingCost),
            quantity: 1,
            name: 'Ongkos Kirim'
          });
        }

        // Add discount as negative item if exists
        if (discountAmount > 0) {
          itemDetails.push({
            id: 'discount',
            price: -Math.round(discountAmount),
            quantity: 1,
            name: 'Diskon'
          });
        }

        // Calculate total from items to ensure it matches gross_amount
        let itemsTotal = itemDetails.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const grossAmount = Math.round(total);

        // Adjust if there's a rounding difference (max 1 rupiah difference allowed)
        const difference = grossAmount - itemsTotal;
        if (Math.abs(difference) > 0 && itemDetails.length > 0) {
          // Adjust the first product item to match the total
          const firstItem = itemDetails.find(item => item.id !== 'shipping' && item.id !== 'discount');
          if (firstItem) {
            const adjustedPrice = firstItem.price + difference;
            if (adjustedPrice > 0) {
              firstItem.price = adjustedPrice;
              itemsTotal = grossAmount;
              console.log('Adjusted first item price by', difference, 'to match gross_amount');
            }
          }
        }

        console.log('Item details:', JSON.stringify(itemDetails, null, 2));
        console.log('Items total:', itemsTotal, 'Gross amount:', grossAmount, 'Difference:', grossAmount - itemsTotal);

        const parameter = {
          transaction_details: {
            order_id: orderDoc._id.toString(),
            gross_amount: grossAmount
          },
          customer_details: {
            email: req.user.email || '',
            first_name: req.user.name || req.user.firstName || ''
          },
          item_details: itemDetails
        };

        console.log('Midtrans parameter:', parameter);
        const midtransResponse = await snap.createTransaction(parameter);
        console.log('Midtrans transaction created:', midtransResponse.token);

        return res.status(200).json({
          success: true,
          message: `Your order has been placed successfully!`,
          order: { _id: orderDoc._id },
          midtrans: {
            token: midtransResponse.token,
            redirect_url: midtransResponse.redirect_url,
            clientKey: process.env.CLIENT_KEY
          }
        });
      } catch (err) {
        console.error('Midtrans error:', err.message);
        // If Midtrans fails, still return order created but notify error
        return res.status(200).json({
          success: true,
          message: `Your order has been placed but payment initiation failed.`,
          order: { _id: orderDoc._id },
          error: err.message
        });
      }
    }

    res.status(200).json({
      success: true,
      message: `Your order has been placed successfully!`,
      order: { _id: orderDoc._id }
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

// search orders api
router.get('/search', auth, async (req, res) => {
  try {
    const { search } = req.query;

    if (!Mongoose.Types.ObjectId.isValid(search)) {
      return res.status(200).json({
        orders: []
      });
    }

    let ordersDoc = null;

    if (req.user.role === ROLES.Admin) {
      ordersDoc = await Order.find({
        _id: Mongoose.Types.ObjectId(search)
      }).populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      });
    } else {
      const user = req.user._id;
      ordersDoc = await Order.find({
        _id: Mongoose.Types.ObjectId(search),
        user
      }).populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      });
    }

    ordersDoc = ordersDoc.filter(order => order.cart);

    if (ordersDoc.length > 0) {
      const newOrders = ordersDoc.map(o => {
        return {
          _id: o._id,
          total: parseFloat(Number(o.total.toFixed(2))),
          created: o.created,
          products: o.cart?.products
        };
      });

      let orders = newOrders.map(o => store.caculateTaxAmount(o));
      orders.sort((a, b) => b.created - a.created);
      res.status(200).json({
        orders
      });
    } else {
      res.status(200).json({
        orders: []
      });
    }
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

// fetch orders api
router.get('/', auth, async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const ordersDoc = await Order.find()
      .sort('-created')
      .populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec();

    const count = await Order.countDocuments();
    const orders = store.formatOrders(ordersDoc);

    res.status(200).json({
      orders,
      totalPages: Math.ceil(count / limit),
      currentPage: Number(page),
      count
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

// fetch my orders api
router.get('/me', auth, async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const user = req.user._id;
    const query = { user };

    const ordersDoc = await Order.find(query)
      .sort('-created')
      .populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec();

    const count = await Order.countDocuments(query);
    const orders = store.formatOrders(ordersDoc);

    res.status(200).json({
      orders,
      totalPages: Math.ceil(count / limit),
      currentPage: Number(page),
      count
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

// fetch order api
router.get('/:orderId', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;

    let orderDoc = null;

    if (req.user.role === ROLES.Admin) {
      orderDoc = await Order.findOne({ _id: orderId }).populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      });
    } else {
      const user = req.user._id;
      orderDoc = await Order.findOne({ _id: orderId, user }).populate({
        path: 'cart',
        populate: {
          path: 'products.product',
          populate: {
            path: 'brand'
          }
        }
      });
    }

    if (!orderDoc || !orderDoc.cart) {
      return res.status(404).json({
        message: `Cannot find order with the id: ${orderId}.`
      });
    }

    let order = {
      _id: orderDoc._id,
      total: orderDoc.total,
      discount: orderDoc.discount || 0,
      created: orderDoc.created,
      totalTax: 0,
      products: orderDoc?.cart?.products,
      cartId: orderDoc.cart._id,
      shipping: orderDoc.shipping || null,
      shippingAddress: orderDoc.shippingAddress || null
    };

    order = store.caculateTaxAmount(order);

    res.status(200).json({
      order
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

router.delete('/cancel/:orderId', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;

    const order = await Order.findOne({ _id: orderId });
    const foundCart = await Cart.findOne({ _id: order.cart });

    increaseQuantity(foundCart.products);

    await Order.deleteOne({ _id: orderId });
    await Cart.deleteOne({ _id: order.cart });

    res.status(200).json({
      success: true
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

router.put('/status/item/:itemId', auth, async (req, res) => {
  try {
    const itemId = req.params.itemId;
    const orderId = req.body.orderId;
    const cartId = req.body.cartId;
    const status = req.body.status || CART_ITEM_STATUS.Cancelled;

    const foundCart = await Cart.findOne({ 'products._id': itemId });
    const foundCartProduct = foundCart.products.find(p => p._id == itemId);

    await Cart.updateOne(
      { 'products._id': itemId },
      {
        'products.$.status': status
      }
    );

    if (status === CART_ITEM_STATUS.Cancelled) {
      // Restore stock per size if size is specified (only restore sizeStock, not general quantity)
      if (foundCartProduct.size && foundCartProduct.size.trim() !== '') {
        const product = await Product.findById(foundCartProduct.product);
        if (product && product.sizeStock) {
          const currentStock = product.sizeStock.get(foundCartProduct.size) || 0;
          const newStock = currentStock + foundCartProduct.quantity;
          await Product.updateOne(
            { _id: foundCartProduct.product },
            { 
              $set: { [`sizeStock.${foundCartProduct.size}`]: newStock }
              // Only restore sizeStock, not general quantity
            }
          );
        } else {
          await Product.updateOne(
            { _id: foundCartProduct.product },
            { $inc: { quantity: foundCartProduct.quantity } }
          );
        }
      } else {
        await Product.updateOne(
          { _id: foundCartProduct.product },
          { $inc: { quantity: foundCartProduct.quantity } }
        );
      }

      const cart = await Cart.findOne({ _id: cartId });
      const items = cart.products.filter(
        item => item.status === CART_ITEM_STATUS.Cancelled
      );

      // All items are cancelled => Cancel order
      if (cart.products.length === items.length) {
        await Order.deleteOne({ _id: orderId });
        await Cart.deleteOne({ _id: cartId });

        return res.status(200).json({
          success: true,
          orderCancelled: true,
          message: `${req.user.role === ROLES.Admin ? 'Order' : 'Your order'
            } has been cancelled successfully`
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Item has been cancelled successfully!'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Item status has been updated successfully!'
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

// Update order status based on tracking status
router.put('/:orderId/tracking-status', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const { trackingStatus } = req.body;

    if (!trackingStatus) {
      return res.status(400).json({
        error: 'Tracking status is required.'
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        error: 'Order not found.'
      });
    }

    // Update tracking status in order shipping
    await Order.updateOne(
      { _id: orderId },
      {
        $set: {
          'shipping.trackingStatus': trackingStatus
        }
      }
    );

    // Map tracking status to cart item status
    let cartItemStatus = CART_ITEM_STATUS.Not_processed;
    const statusLower = trackingStatus.toLowerCase();
    
    if (statusLower.includes('delivered') || statusLower.includes('terkirim') || statusLower.includes('selesai')) {
      cartItemStatus = CART_ITEM_STATUS.Delivered;
    } else if (statusLower.includes('shipped') || statusLower.includes('dikirim') || statusLower.includes('on delivery') || statusLower.includes('dalam perjalanan') || statusLower.includes('in transit')) {
      cartItemStatus = CART_ITEM_STATUS.Shipped;
    } else if (statusLower.includes('processing') || statusLower.includes('diproses') || statusLower.includes('pickup') || statusLower.includes('pick up')) {
      cartItemStatus = CART_ITEM_STATUS.Processing;
    } else if (statusLower.includes('cancel') || statusLower.includes('batal')) {
      cartItemStatus = CART_ITEM_STATUS.Cancelled;
    }

    // Update all cart items status if they are not cancelled
    const cart = await Cart.findById(order.cart);
    if (cart) {
      const updatePromises = cart.products
        .filter(item => item.status !== CART_ITEM_STATUS.Cancelled)
        .map(item => {
          return Cart.updateOne(
            { 'products._id': item._id },
            {
              'products.$.status': cartItemStatus
            }
          );
        });

      await Promise.all(updatePromises);
    }

    res.status(200).json({
      success: true,
      message: 'Order status updated successfully.',
      trackingStatus: trackingStatus,
      cartItemStatus: cartItemStatus
    });
  } catch (error) {
    console.error('Error updating order tracking status:', error);
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

const increaseQuantity = async products => {
  let bulkOptions = [];
  
  for (const item of products) {
    if (item.size && item.size.trim() !== '') {
      // Increase stock per size only (don't increase general quantity)
      const product = await Product.findById(item.product);
      if (product && product.sizeStock) {
        const currentStock = product.sizeStock.get(item.size) || 0;
        const newStock = currentStock + item.quantity;
        
        bulkOptions.push({
          updateOne: {
            filter: { _id: item.product },
            update: { 
              $set: { [`sizeStock.${item.size}`]: newStock }
              // Only increase sizeStock, not general quantity
            }
          }
        });
      } else {
        // Fallback to general quantity if sizeStock doesn't exist
        bulkOptions.push({
          updateOne: {
            filter: { _id: item.product },
            update: { $inc: { quantity: item.quantity } }
          }
        });
      }
    } else {
      // No size specified, increase general quantity
      bulkOptions.push({
        updateOne: {
          filter: { _id: item.product },
          update: { $inc: { quantity: item.quantity } }
        }
      });
    }
  }

  if (bulkOptions.length > 0) {
    await Product.bulkWrite(bulkOptions);
  }
};

/**
 * POST /api/order/:orderId/generate-label
 * Generate label order dan dapatkan AWB number
 * Hanya untuk Admin atau Merchant
 */
router.post('/:orderId/generate-label', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const userRole = req.user.role;

    // Hanya Admin atau Merchant yang bisa generate label
    if (userRole !== ROLES.Admin && userRole !== ROLES.Merchant) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized. Only Admin or Merchant can generate labels.'
      });
    }

    // Get order
    const orderDoc = await Order.findById(orderId)
      .populate('user')
      .populate({
        path: 'cart',
        populate: {
          path: 'products.product'
        }
      });

    if (!orderDoc) {
      return res.status(404).json({
        success: false,
        error: 'Order not found'
      });
    }

    // Validasi shipping info
    if (!orderDoc.shipping || !orderDoc.shipping.courier) {
      return res.status(400).json({
        success: false,
        error: 'Shipping information not found. Please ensure order has shipping details.'
      });
    }

    // Get user info
    const user = await User.findById(orderDoc.user);

    // Gunakan address dari order (yang diinput saat checkout)
    const orderAddress = orderDoc.shippingAddress;

    // Validasi: pastikan order memiliki address information
    if (!orderAddress || !orderAddress.districtId) {
      return res.status(400).json({
        success: false,
        error: 'Shipping address not found in order. The order was created without address information. Please contact support.'
      });
    }

    // Prepare order data untuk Komerce Store Order API
    // Format sesuai dokumentasi Komerce API
    const cartDoc = await Cart.findById(orderDoc.cart).populate('products.product');

    if (!cartDoc) {
      return res.status(400).json({
        success: false,
        error: 'Cart not found for this order'
      });
    }

    // Format phone number (harus start dengan 62 atau 8, bukan 0 atau +62)
    const formatPhone = (phone) => {
      if (!phone) return '';
      let formatted = phone.toString().trim();
      // Remove +62, 0, spaces, dashes
      formatted = formatted.replace(/^\+62/, '').replace(/^0/, '').replace(/[\s-]/g, '');
      // Jika tidak start dengan 62 atau 8, tambahkan 62
      if (!formatted.startsWith('62') && !formatted.startsWith('8')) {
        formatted = '62' + formatted;
      }
      return formatted;
    };

    // Calculate totals
    const productTotal = cartDoc.products.reduce((sum, item) => {
      return sum + ((item.product?.price || 0) * (item.quantity || 1));
    }, 0);

    const totalWeight = cartDoc.products.reduce((sum, item) => {
      return sum + ((item.product?.weight || 1000) * (item.quantity || 1));
    }, 0);

    const serviceFee = 0;
    const additionalCost = 0;
    const codValue = 0;

    // Fetch ongkir dari Komerce tariff API agar shipping_cost, cashback, grandtotal match
    let shippingCost = orderDoc.shipping?.cost || 0;
    let shippingCashback = 0;
    let grandTotal = productTotal + shippingCost;

    const originDistrictId = parseInt(process.env.ORIGIN_DISTRICT_ID || '979');
    const destDistrictId = parseInt(orderAddress.districtId || '');
    const courierCode = (orderDoc.shipping.courier || 'jne').toLowerCase();
    const serviceCode = (orderDoc.shipping.service || '').toUpperCase();
    const originPinPoint = process.env.ORIGIN_PIN_POINT || '';

    console.log('[ShippingRefresh] params:', { originDistrictId, destDistrictId, totalWeight, courierCode, serviceCode, productTotal });

    if (originDistrictId && destDistrictId && !isNaN(destDistrictId)) {
      try {
        const costResult = await rajaOngkir.getShippingCostForOrder(
          originDistrictId,
          destDistrictId,
          totalWeight,
          courierCode,
          productTotal,
          originPinPoint,
          ''
        );
        console.log('[ShippingRefresh] result:', JSON.stringify({ success: costResult.success, error: costResult.error, data: costResult.data }));

        if (costResult.success && Array.isArray(costResult.data) && costResult.data.length > 0) {
          // Cari service yang cocok berdasarkan shipping_name dan service_name
          const matched = costResult.data.find(item =>
            item.shipping_name?.toUpperCase() === courierCode.toUpperCase() &&
            item.service_name?.toUpperCase() === serviceCode
          ) || costResult.data.find(item =>
            item.shipping_name?.toUpperCase() === courierCode.toUpperCase()
          );

          console.log('[ShippingRefresh] matched:', matched);

          if (matched) {
            shippingCost = matched.shipping_cost;
            shippingCashback = matched.shipping_cashback || 0;
            // grandtotal dari Komerce = product total + shipping_cost (sudah dihitung Komerce)
            grandTotal = matched.grandtotal || (productTotal + shippingCost - shippingCashback);
            console.log('[ShippingRefresh] updated:', { shippingCost, shippingCashback, grandTotal });
          }
        }
      } catch (e) {
        console.warn('[ShippingRefresh] error:', e.message);
      }
    }

    // Fungsi untuk menghitung insurance_value berdasarkan courier
    // Minimum order value untuk insurance adalah IDR 300,000
    const calculateInsuranceValue = (courier, totalProductPrice, grandTotal) => {
      const MIN_ORDER_VALUE_FOR_INSURANCE = 300000;

      // Jika total product price kurang dari minimum, return 0
      if (totalProductPrice < MIN_ORDER_VALUE_FOR_INSURANCE) {
        return 0;
      }

      const courierUpper = courier.toUpperCase();
      let insuranceValue = 0;

      switch (courierUpper) {
        case 'JNE':
          // (0.2% * total_product_price) + Rp5.000
          insuranceValue = (totalProductPrice * 0.002) + 5000;
          break;

        case 'SICEPAT':
          // 0.3% * grand_total (hanya jika grand_total > IDR 500.000)
          if (grandTotal > 500000) {
            insuranceValue = grandTotal * 0.003;
          } else {
            insuranceValue = 0;
          }
          break;

        case 'IDEXPRESS':
        case 'ID EXPRESS':
          // 0.2% * total_product_price
          insuranceValue = totalProductPrice * 0.002;
          break;

        case 'SAP':
          // (0.3% * total_product_price) + Rp2.000/AWB
          insuranceValue = (totalProductPrice * 0.003) + 2000;
          break;

        case 'NINJA':
        case 'NINJA EXPRESS':
          // Jika total_product_price ≤ IDR 1.000.000, insurance_value = IDR 2.500
          // Jika total_product_price > IDR 1.000.000, insurance_value = 0.25% × total_product_price
          if (totalProductPrice <= 1000000) {
            insuranceValue = 2500;
          } else {
            insuranceValue = totalProductPrice * 0.0025;
          }
          break;

        case 'JNT':
        case 'J&T':
        case 'JNT EXPRESS':
          // 0.2% * total_product_price
          insuranceValue = totalProductPrice * 0.002;
          break;

        case 'LION':
        case 'LION PARCEL':
          // 0.3% * total_product_price
          insuranceValue = totalProductPrice * 0.003;
          break;

        case 'GOSEND':
          // Default ke Silver Insurance (Rp1.000)
          // Bisa diubah ke Gold (Rp2.000) atau Platinum (Rp5.000) jika diperlukan
          insuranceValue = 1000;
          break;

        default:
          // Untuk courier lain, gunakan formula default: 0.2% dari total_product_price
          insuranceValue = totalProductPrice * 0.002;
          break;
      }

      // Pastikan insurance_value adalah float dengan 2 decimal places
      return parseFloat(insuranceValue.toFixed(2));
    };

    // Format order date (YYYY-MM-DD)
    const orderDate = new Date(orderDoc.created).toISOString().split('T')[0];

    // Validasi field required untuk shipper
    if (!process.env.ORIGIN_NAME || !process.env.ORIGIN_PHONE || !process.env.ORIGIN_ADDRESS || !process.env.ORIGIN_EMAIL) {
      return res.status(400).json({
        success: false,
        error: 'Origin address configuration incomplete. Please set ORIGIN_NAME, ORIGIN_PHONE, ORIGIN_ADDRESS, and ORIGIN_EMAIL in environment variables.'
      });
    }

    // Map courier code/name ke format yang diharapkan Komerce API
    // Komerce API mengharapkan courier code dalam format uppercase (JNE, POS, TIKI, dll)
    const mapCourierToKomerce = (courier) => {
      if (!courier) return 'JNE'; // Default

      const courierLower = courier.toLowerCase().trim();

      // Mapping courier codes dan names ke format Komerce
      const courierMap = {
        'jne': 'JNE',
        'pos': 'POS',
        'pos indonesia': 'POS',
        'tiki': 'TIKI',
        'sicepat': 'SICEPAT',
        'jnt': 'JNT',
        'jnt express': 'JNT',
        'ninja': 'NINJA',
        'ninja express': 'NINJA',
        'lion': 'LION',
        'lion parcel': 'LION',
        'anteraja': 'ANTERAJA',
        'rex': 'REX',
        'rpx': 'RPX',
        'sentral': 'SENTRAL',
        'star': 'STAR',
        'wahana': 'WAHANA',
        'dse': 'DSE'
      };

      // Cek apakah courier ada di map
      if (courierMap[courierLower]) {
        return courierMap[courierLower];
      }

      // Jika tidak ada di map, coba extract code dari name
      // Contoh: "JNE" -> "JNE", "POS Indonesia" -> "POS"
      const extractedCode = courierLower.split(' ')[0];
      if (courierMap[extractedCode]) {
        return courierMap[extractedCode];
      }

      // Jika masih tidak ditemukan, gunakan uppercase dari input
      return courier.toUpperCase();
    };

    const mappedCourier = mapCourierToKomerce(orderDoc.shipping.courier);

    // Hitung insurance_value berdasarkan courier yang sudah di-mapping
    const insuranceValue = calculateInsuranceValue(mappedCourier, productTotal, grandTotal);

    // Commodity code diperlukan untuk beberapa courier seperti LION
    // Panjang harus antara 3-6 karakter
    // Default: 'GEN' (3 karakter) untuk barang umum, bisa di-set via env atau dari product
    let defaultCommodityCode = process.env.DEFAULT_COMMODITY_CODE || 'GEN';

    // Validasi panjang commodity_code (3-6 karakter)
    if (defaultCommodityCode.length < 3 || defaultCommodityCode.length > 6) {
      console.warn(`Invalid commodity_code length: ${defaultCommodityCode.length}. Using default 'GEN'.`);
      defaultCommodityCode = 'GEN';
    }

    // Untuk LION, commodity_code wajib diisi
    // Bisa juga ditambahkan untuk courier lain jika diperlukan
    const requiresCommodityCode = mappedCourier === 'LION';

    const komerceOrderData = {
      order_date: orderDate,
      brand_name: process.env.BRAND_NAME || process.env.ORIGIN_NAME || 'Store Name',
      shipper_name: process.env.ORIGIN_NAME,
      shipper_phone: formatPhone(process.env.ORIGIN_PHONE),
      shipper_destination_id: parseInt(process.env.ORIGIN_DISTRICT_ID || '979'),
      shipper_address: process.env.ORIGIN_ADDRESS,
      origin_pin_point: process.env.ORIGIN_PIN_POINT || '',
      shipper_email: process.env.ORIGIN_EMAIL,
      receiver_name: req.body.destinationName || orderAddress.fullName || (user.firstName || '') + ' ' + (user.lastName || '') || 'Customer',
      receiver_phone: formatPhone(req.body.destinationPhone || orderAddress.phone || user.phoneNumber || '81234567890'),
      receiver_destination_id: parseInt(req.body.destinationDistrictId || orderAddress.districtId || ''),
      receiver_address: req.body.destinationAddress || orderAddress.address || '',
      destination_pin_point: req.body.destinationPinPoint || '',
      receiver_email: req.body.destinationEmail || orderAddress.email || user.email || 'customer@example.com',
      shipping: mappedCourier,
      shipping_type: orderDoc.shipping.service || 'REG',
      payment_method: 'BANK TRANSFER', // Default, bisa diubah jika ada COD
      shipping_cost: shippingCost,
      shipping_cashback: shippingCashback,
      service_fee: serviceFee,
      additional_cost: additionalCost,
      grand_total: grandTotal,
      cod_value: codValue,
      insurance_value: insuranceValue,
      // Tambahkan commodity_code jika diperlukan (untuk LION dan courier lain yang memerlukan)
      ...(requiresCommodityCode && { commodity_code: defaultCommodityCode }),
      order_details: cartDoc.products.map(item => ({
        product_name: item.product?.name || 'Item',
        product_variant_name: item.product?.variant || '',
        product_price: Math.round(item.product?.price || 0),
        product_weight: item.product?.weight || 1000, // gram
        product_width: item.product?.width || 10, // cm
        product_height: item.product?.height || 8, // cm
        product_length: item.product?.length || 50, // cm
        qty: item.quantity || 1,
        subtotal: Math.round((item.product?.price || 0) * (item.quantity || 1)),
        // Tambahkan commodity_code di order_details juga jika diperlukan
        ...(requiresCommodityCode && {
          commodity_code: (() => {
            const productCommodityCode = item.product?.commodityCode || defaultCommodityCode;
            // Pastikan panjang antara 3-6 karakter
            if (productCommodityCode.length >= 3 && productCommodityCode.length <= 6) {
              return productCommodityCode;
            }
            return defaultCommodityCode;
          })()
        })
      }))
    };

    console.log('Storing order to Komerce:', komerceOrderData);

    // Cek apakah order sudah pernah di-store ke Komerce sebelumnya
    // Jika sudah ada komerceOrderNo, gunakan itu langsung tanpa store ulang
    const existingKomerceOrderNo = orderDoc.shipping?.komerceOrderNo;
    const existingKomerceOrderId = orderDoc.shipping?.komerceOrderId;
    
    let storeResult;
    let komerceOrderId;
    let komerceOrderNo;
    
    if (existingKomerceOrderNo && existingKomerceOrderNo.trim() !== '') {
      // Order sudah pernah di-store, gunakan order_no yang sudah ada
      console.log('Using existing Komerce order:', {
        order_no: existingKomerceOrderNo,
        order_id: existingKomerceOrderId
      });
      
      komerceOrderId = existingKomerceOrderId;
      komerceOrderNo = existingKomerceOrderNo;
      storeResult = { success: true, data: { order_id: komerceOrderId, order_no: komerceOrderNo } };
    } else {
      // Step 1: Store Order ke Komerce (hanya jika belum pernah di-store)
      storeResult = await rajaOngkir.storeOrder(komerceOrderData);

      if (!storeResult.success) {
        // Berikan error message yang lebih informatif
        let errorMessage = storeResult.error || 'Failed to store order to Komerce';

        // Jika error terkait balance, berikan pesan yang lebih jelas
        if (errorMessage.toLowerCase().includes('balance') ||
          errorMessage.toLowerCase().includes('insufficient') ||
          errorMessage.toLowerCase().includes('saldo')) {
          errorMessage = 'Saldo Komerce tidak mencukupi untuk membuat order. Silakan top up saldo terlebih dahulu melalui dashboard Komerce.';
        }

        return res.status(400).json({
          success: false,
          error: errorMessage,
          errorCode: 'INSUFFICIENT_BALANCE',
          details: 'Pastikan saldo Komerce Anda mencukupi untuk biaya pengiriman. Silakan hubungi administrator untuk top up saldo.'
        });
      }

      // Extract order_id dan order_no dari response
      // Cek berbagai kemungkinan field name
      komerceOrderId = storeResult.data.order_id || 
                          storeResult.data.id || 
                          storeResult.data.orderId ||
                          null;
    
      komerceOrderNo = storeResult.data.order_no || 
                          storeResult.data.orderNo || 
                          storeResult.data.order_number ||
                          storeResult.data['order_no'] ||
                          '';
      
      console.log('Extracted from store order response:', {
        order_id: komerceOrderId,
        order_no: komerceOrderNo,
        allKeys: Object.keys(storeResult.data || {}),
        fullData: storeResult.data
      });
      
      // Simpan order_id dan order_no ke database
      if (komerceOrderId || komerceOrderNo) {
        await Order.updateOne(
          { _id: orderId },
          {
            $set: {
              'shipping.komerceOrderId': komerceOrderId,
              'shipping.komerceOrderNo': komerceOrderNo
            }
          }
        );
      }
    }

    if (!komerceOrderId && !komerceOrderNo) {
      return res.status(400).json({
        success: false,
        error: 'Komerce order ID or order number not found in response',
        responseData: storeResult.data
      });
    }

    console.log('Order stored to Komerce:', {
      order_id: komerceOrderId,
      order_no: komerceOrderNo,
      fullResponse: storeResult.data
    });

    // Validasi: order_no WAJIB ada untuk schedule pickup dan print label
    // order_no biasanya format: KOM93589202512160900 (string dengan prefix KOM)
    // order_id adalah integer dan TIDAK bisa digunakan untuk print label
    if (!komerceOrderNo || komerceOrderNo.trim() === '') {
      // Simpan order_id untuk retry nanti
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            'shipping.komerceOrderId': komerceOrderId,
            'shipping.komerceOrderNo': '' // Kosong karena belum ada
          }
        }
      );

      return res.status(400).json({
        success: false,
        error: 'Order number (order_no) tidak ditemukan dalam response. Order sudah disimpan ke Komerce dengan order_id, tapi order_no belum tersedia.',
        komerceOrderId: komerceOrderId,
        komerceOrderNo: komerceOrderNo,
        responseData: storeResult.data,
        suggestion: 'Order number biasanya tersedia beberapa saat setelah order disimpan. Coba generate label lagi setelah beberapa detik, atau gunakan retry-label endpoint jika order sudah memiliki komerceOrderId.'
      });
    }

    const orderNoForLabel = komerceOrderNo.trim();
    
    // Validasi format order_no (harus string, biasanya dimulai dengan KOM atau panjang minimal tertentu)
    // Jika order_no terlihat seperti integer (hanya angka), kemungkinan itu adalah order_id yang salah
    if (/^\d+$/.test(orderNoForLabel) && orderNoForLabel.length < 10) {
      // Ini kemungkinan order_id, bukan order_no
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            'shipping.komerceOrderId': komerceOrderId,
            'shipping.komerceOrderNo': orderNoForLabel
          }
        }
      );

      return res.status(400).json({
        success: false,
        error: `Order number yang diterima terlihat seperti order_id (${orderNoForLabel}), bukan order_no yang valid. Order_no biasanya format seperti 'KOM93589202512160900'. Order sudah disimpan dengan order_id: ${komerceOrderId}. Silakan tunggu beberapa saat dan coba lagi, atau gunakan retry-label endpoint.`,
        komerceOrderId: komerceOrderId,
        komerceOrderNo: orderNoForLabel,
        responseData: storeResult.data,
        suggestion: 'Order number mungkin belum tersedia langsung setelah store order. Tunggu beberapa detik dan coba generate label lagi, atau gunakan retry-label endpoint.'
      });
    }

    // Step 2: Schedule Pickup untuk order (diperlukan sebelum print label)
    // totalWeight sudah dihitung di atas

    // Tentukan vehicle type berdasarkan weight
    // Motor: < 5kg, Mobil: 5-10kg, Truk: >= 10kg
    let pickupVehicle = 'Motor';
    if (totalWeight >= 10000) { // 10kg atau lebih
      pickupVehicle = 'Truk';
    } else if (totalWeight >= 5000) { // 5kg atau lebih
      pickupVehicle = 'Mobil';
    }

    // Hitung pickup date dan time (minimal 90 menit dari sekarang atau order creation time)
    const now = new Date();
    const orderCreated = new Date(orderDoc.created);
    const baseTime = orderCreated > now ? orderCreated : now;
    
    // Tambahkan 90 menit (5400000 ms) + buffer 30 menit untuk safety
    const pickupDateTime = new Date(baseTime.getTime() + (90 + 30) * 60 * 1000);
    
    // Format pickup date (YYYY-MM-DD)
    const pickupDate = pickupDateTime.toISOString().split('T')[0];
    
    // Format pickup time (HH:MM)
    const hours = String(pickupDateTime.getHours()).padStart(2, '0');
    const minutes = String(pickupDateTime.getMinutes()).padStart(2, '0');
    const pickupTime = `${hours}:${minutes}`;

    console.log('Scheduling pickup:', {
      orderNo: orderNoForLabel,
      pickupDate: pickupDate,
      pickupTime: pickupTime,
      pickupVehicle: pickupVehicle,
      totalWeight: totalWeight
    });

    const pickupResult = await rajaOngkir.schedulePickup(
      orderNoForLabel,
      pickupDate,
      pickupTime,
      pickupVehicle
    );

    if (!pickupResult.success) {
      // Order sudah di-store, tapi pickup gagal
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            'shipping.komerceOrderId': komerceOrderId,
            'shipping.komerceOrderNo': komerceOrderNo
          }
        }
      );

      return res.status(400).json({
        success: false,
        error: pickupResult.error || 'Failed to schedule pickup. Order stored but pickup not scheduled.',
        komerceOrderId: komerceOrderId,
        komerceOrderNo: komerceOrderNo,
        details: pickupResult.details || null,
        suggestion: 'Pastikan pickup date dan time minimal 90 menit dari sekarang. Coba schedule pickup manual atau gunakan retry endpoint.'
      });
    }

    // Jika pickup berhasil, dapatkan AWB dari response pickup (jika ada)
    const awbFromPickup = pickupResult.awb || pickupResult.data?.awb;

    console.log('Pickup scheduled successfully:', {
      orderNo: orderNoForLabel,
      awb: awbFromPickup,
      pickupData: pickupResult.data
    });

    // Step 3: Print Label untuk mendapatkan AWB (jika belum dapat dari pickup)
    const pageFormat = req.body.page || 'page_5'; // Default thermal 10cm x 10cm
    const labelResult = await rajaOngkir.printLabel(orderNoForLabel, pageFormat);

    if (!labelResult.success) {
      // Order sudah di-store, tapi label gagal
      // Simpan komerce order ID untuk retry nanti
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            'shipping.komerceOrderId': komerceOrderId,
            'shipping.komerceOrderNo': komerceOrderNo
          }
        }
      );

      // Berikan error message yang lebih informatif
      let errorMessage = labelResult.error || 'Failed to print label. Order stored but AWB not available.';
      
      // Tambahkan informasi tambahan jika ada
      if (labelResult.details) {
        console.error('Print Label error details:', labelResult.details);
      }
      
      // Jika error terkait order_no not found, berikan saran
      if (errorMessage.toLowerCase().includes('not found') || 
          errorMessage.toLowerCase().includes('order_no')) {
        errorMessage = `Order number tidak ditemukan atau order belum siap untuk print label. Order ID: ${komerceOrderId}, Order No: ${komerceOrderNo}. Pastikan order sudah di-schedule untuk pickup terlebih dahulu.`;
      }

      return res.status(400).json({
        success: false,
        error: errorMessage,
        komerceOrderId: komerceOrderId,
        komerceOrderNo: komerceOrderNo,
        details: labelResult.details || null,
        suggestion: 'Pastikan order sudah di-schedule untuk pickup sebelum generate label. Gunakan retry-label endpoint jika order sudah ada komerceOrderId.'
      });
    }

    // Extract AWB dari response
    // Prioritas: AWB dari pickup > AWB dari label response > order_no
    const awbNumber = awbFromPickup ||
      labelResult.data.airway_bill ||
      labelResult.data.awb ||
      labelResult.data.airwayBill ||
      labelResult.data.cnote ||
      komerceOrderNo || // Fallback ke order_no jika AWB tidak ada di response
      komerceOrderId?.toString();

    // Label response memberikan path dan base64, bukan langsung AWB
    // AWB biasanya sama dengan order_no atau bisa di-extract dari label
    const labelPath = labelResult.data.path || '';
    const labelBase64 = labelResult.data.base_64 || '';

    console.log('Label printed, AWB:', awbNumber);

    // Update order dengan AWB dan set status Processing
    await Order.updateOne(
      { _id: orderId },
      {
        $set: {
          'shipping.airwayBill': awbNumber,
          'shipping.komerceOrderId': komerceOrderId,
          'shipping.komerceOrderNo': komerceOrderNo,
          'shipping.labelPrintedAt': new Date(),
          'shipping.trackingStatus': 'Dipacking'
        }
      }
    );

    // Update cart item status ke Processing
    const cartForUpdate = await Cart.findById(orderDoc.cart);
    if (cartForUpdate) {
      const bulkOps = cartForUpdate.products
        .filter(item => item.status !== CART_ITEM_STATUS.Cancelled)
        .map(item => ({
          updateOne: {
            filter: { _id: orderDoc.cart, 'products._id': item._id },
            update: { $set: { 'products.$.status': CART_ITEM_STATUS.Processing } }
          }
        }));
      if (bulkOps.length > 0) await Cart.bulkWrite(bulkOps);
    }

    // Build label URL jika ada path
    const useSandbox = process.env.KOMERCE_USE_SANDBOX !== 'false' && process.env.NODE_ENV !== 'production';
    const komerceOrderApiUrl = useSandbox
      ? (process.env.KOMERCE_ORDER_API_URL || 'https://api-sandbox.collaborator.komerce.id')
      : (process.env.KOMERCE_ORDER_API_URL || 'https://api.collaborator.komerce.id');
    const labelUrl = labelPath ? `${komerceOrderApiUrl}/order${labelPath}` : null;

    res.status(200).json({
      success: true,
      message: 'Label generated successfully',
      data: {
        airwayBill: awbNumber,
        komerceOrderId: komerceOrderId,
        komerceOrderNo: komerceOrderNo,
        labelUrl: labelUrl,
        labelBase64: labelBase64 || null
      }
    });
  } catch (error) {
    console.error('Generate label error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate label',
      details: error.message
    });
  }
});

/**
 * POST /api/order/:orderId/retry-label
 * Retry print label jika sebelumnya gagal (jika sudah ada komerceOrderId)
 */
router.post('/:orderId/retry-label', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const userRole = req.user.role;

    if (userRole !== ROLES.Admin && userRole !== ROLES.Merchant) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized'
      });
    }

    const orderDoc = await Order.findById(orderId);

    if (!orderDoc) {
      return res.status(404).json({
        success: false,
        error: 'Order not found'
      });
    }

    const komerceOrderId = orderDoc.shipping?.komerceOrderId;

    if (!komerceOrderId) {
      return res.status(400).json({
        success: false,
        error: 'Komerce order ID not found. Please generate label first.'
      });
    }

    // Print label
    const labelResult = await rajaOngkir.printLabel(komerceOrderId);

    if (!labelResult.success) {
      return res.status(400).json({
        success: false,
        error: labelResult.error || 'Failed to print label'
      });
    }

    const awbNumber = labelResult.data.airway_bill ||
      labelResult.data.awb ||
      labelResult.data.airwayBill ||
      labelResult.data.cnote;

    if (!awbNumber) {
      return res.status(400).json({
        success: false,
        error: 'AWB number not found in label response'
      });
    }

    // Update order dengan AWB
    await Order.updateOne(
      { _id: orderId },
      {
        $set: {
          'shipping.airwayBill': awbNumber,
          'shipping.labelPrintedAt': new Date()
        }
      }
    );

    res.status(200).json({
      success: true,
      message: 'Label generated successfully',
      data: {
        airwayBill: awbNumber,
        labelUrl: labelResult.data.label_url || labelResult.data.url || null
      }
    });
  } catch (error) {
    console.error('Retry label error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate label'
    });
  }
});

/**
 * GET /api/order/:orderId/label
 * Download label PDF dari Komerce
 */
router.get('/:orderId/label', auth, async (req, res) => {
  try {
    const orderDoc = await Order.findById(req.params.orderId);
    if (!orderDoc) return res.status(404).json({ success: false, error: 'Order not found' });

    const komerceOrderNo = orderDoc.shipping?.komerceOrderNo;
    if (!komerceOrderNo) return res.status(400).json({ success: false, error: 'Label belum dibuat.' });

    const labelResult = await rajaOngkir.printLabel(komerceOrderNo, req.query.page || 'page_5');

    if (!labelResult.success) {
      return res.status(400).json({ success: false, error: labelResult.error });
    }

    const base64 = labelResult.data.base_64;
    const labelPath = labelResult.data.path || '';

    if (base64) {
      // Kirim sebagai PDF download
      const buffer = Buffer.from(base64, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="label-${komerceOrderNo}.pdf"`);
      return res.send(buffer);
    }

    // Fallback: redirect ke URL Komerce
    if (labelPath) {
      const USE_SANDBOX = process.env.KOMERCE_USE_SANDBOX !== 'false' && process.env.NODE_ENV !== 'production';
      const baseUrl = USE_SANDBOX
        ? 'https://api-sandbox.collaborator.komerce.id'
        : 'https://api.collaborator.komerce.id';
      return res.redirect(`${baseUrl}${labelPath}`);
    }

    res.status(400).json({ success: false, error: 'Label tidak tersedia.' });
  } catch (error) {
    console.error('Download label error:', error);
    res.status(500).json({ success: false, error: 'Gagal mengunduh label.' });
  }
});

/**
 * POST /api/order/:orderId/schedule-pickup
 * Jadwalkan pickup paket ke Komerce API
 */
router.post('/:orderId/schedule-pickup', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const userRole = req.user.role;

    if (userRole !== ROLES.Admin && userRole !== ROLES.Merchant) {
      return res.status(403).json({ success: false, error: 'Unauthorized' });
    }

    const orderDoc = await Order.findById(orderId);
    if (!orderDoc) return res.status(404).json({ success: false, error: 'Order not found' });

    const komerceOrderNo = orderDoc.shipping?.komerceOrderNo;
    if (!komerceOrderNo) {
      return res.status(400).json({ success: false, error: 'Nomor order Komerce tidak ditemukan. Generate label terlebih dahulu.' });
    }

    const { pickupDate, pickupTime, pickupVehicle = 'Motor' } = req.body;

    if (!pickupDate || !pickupTime) {
      return res.status(400).json({ success: false, error: 'pickupDate dan pickupTime wajib diisi.' });
    }

    // Validasi: pickup time minimal 90 menit dari sekarang
    const pickupDateTime = new Date(`${pickupDate}T${pickupTime}:00`);
    const minPickupTime = new Date(Date.now() + 90 * 60 * 1000);
    if (pickupDateTime < minPickupTime) {
      return res.status(400).json({ success: false, error: 'Waktu pickup minimal 90 menit dari sekarang.' });
    }

    const pickupResult = await rajaOngkir.schedulePickup(komerceOrderNo, pickupDate, pickupTime, pickupVehicle);

    if (!pickupResult.success) {
      return res.status(400).json({ success: false, error: pickupResult.error || 'Gagal menjadwalkan pickup' });
    }

    // Simpan AWB jika ada dari response pickup
    const awb = pickupResult.awb || pickupResult.data?.awb;
    if (awb) {
      await Order.updateOne({ _id: orderId }, { $set: { 'shipping.airwayBill': awb } });
    }

    res.status(200).json({
      success: true,
      message: 'Pickup berhasil dijadwalkan',
      awb: awb || null,
      orderNo: komerceOrderNo,
      pickupDate,
      pickupTime,
      pickupVehicle,
      data: pickupResult.data
    });
  } catch (error) {
    console.error('Schedule pickup error:', error);
    res.status(500).json({ success: false, error: 'Gagal menjadwalkan pickup' });
  }
});

/**
 * POST /api/order/:orderId/simulate-pickup
 * Simulasi pickup paket (update status ke Processing/Shipped)
 * Hanya untuk development/sandbox
 */
router.post('/:orderId/simulate-pickup', auth, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const userRole = req.user.role;

    if (userRole !== ROLES.Admin && userRole !== ROLES.Merchant) {
      return res.status(403).json({ success: false, error: 'Unauthorized' });
    }

    const orderDoc = await Order.findById(orderId);
    if (!orderDoc) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    if (!orderDoc.shipping?.airwayBill) {
      return res.status(400).json({ success: false, error: 'Generate label terlebih dahulu sebelum simulasi pickup.' });
    }

    const step = req.body.step || 'pickup'; // pickup | transit | delivered

    const statusMap = {
      pickup: { tracking: 'Dipacking', cart: CART_ITEM_STATUS.Processing },
      transit: { tracking: 'Dikirim', cart: CART_ITEM_STATUS.Shipped },
      delivered: { tracking: 'Terkirim', cart: CART_ITEM_STATUS.Delivered }
    };

    const target = statusMap[step] || statusMap['pickup'];

    // Update shipping tracking status
    await Order.updateOne(
      { _id: orderId },
      { $set: { 'shipping.trackingStatus': target.tracking } }
    );

    // Update semua cart item status menggunakan bulkWrite
    const cart = await Cart.findById(orderDoc.cart);
    if (cart) {
      const bulkOps = cart.products
        .filter(item => item.status !== CART_ITEM_STATUS.Cancelled)
        .map(item => ({
          updateOne: {
            filter: { _id: orderDoc.cart, 'products._id': item._id },
            update: { $set: { 'products.$.status': target.cart } }
          }
        }));
      if (bulkOps.length > 0) {
        await Cart.bulkWrite(bulkOps);
      }
    }

    res.status(200).json({
      success: true,
      message: `Simulasi berhasil: ${target.tracking}`,
      step,
      trackingStatus: target.tracking,
      cartItemStatus: target.cart
    });
  } catch (error) {
    console.error('Simulate pickup error:', error);
    res.status(500).json({ success: false, error: 'Failed to simulate pickup' });
  }
});

module.exports = router;
