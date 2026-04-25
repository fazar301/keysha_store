const express = require('express');
const router = express.Router();

// Bring in Models & Utils
const Cart = require('../../models/cart');
const Product = require('../../models/product');
const auth = require('../../middleware/auth');
const store = require('../../utils/store');

router.post('/add', auth, async (req, res) => {
  try {
    const user = req.user._id;
    const items = req.body.products;

    const products = store.caculateItemsSalesTax(items);

    const cart = new Cart({
      user,
      products
    });

    const cartDoc = await cart.save();

    decreaseQuantity(products);

    res.status(200).json({
      success: true,
      cartId: cartDoc.id
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

router.delete('/delete/:cartId', auth, async (req, res) => {
  try {
    await Cart.deleteOne({ _id: req.params.cartId });

    res.status(200).json({
      success: true
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

router.post('/add/:cartId', auth, async (req, res) => {
  try {
    const product = req.body.product;
    const query = { _id: req.params.cartId };

    await Cart.updateOne(query, { $push: { products: product } }).exec();

    res.status(200).json({
      success: true
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

router.delete('/delete/:cartId/:productId', auth, async (req, res) => {
  try {
    const product = { product: req.params.productId };
    const query = { _id: req.params.cartId };

    await Cart.updateOne(query, { $pull: { products: product } }).exec();

    res.status(200).json({
      success: true
    });
  } catch (error) {
    res.status(400).json({
      error: 'Your request could not be processed. Please try again.'
    });
  }
});

const decreaseQuantity = async products => {
  let bulkOptions = [];
  
  for (const item of products) {
    if (item.size && item.size.trim() !== '') {
      // Decrease stock per size only (don't decrease general quantity)
      const product = await Product.findById(item.product);
      if (product && product.sizeStock) {
        const currentStock = product.sizeStock.get(item.size) || 0;
        const newStock = Math.max(0, currentStock - item.quantity);
        
        bulkOptions.push({
          updateOne: {
            filter: { _id: item.product },
            update: { 
              $set: { [`sizeStock.${item.size}`]: newStock }
              // Only decrease sizeStock, not general quantity
            }
          }
        });
      } else {
        // Fallback to general quantity if sizeStock doesn't exist
        bulkOptions.push({
          updateOne: {
            filter: { _id: item.product },
            update: { $inc: { quantity: -item.quantity } }
          }
        });
      }
    } else {
      // No size specified, decrease general quantity
      bulkOptions.push({
        updateOne: {
          filter: { _id: item.product },
          update: { $inc: { quantity: -item.quantity } }
        }
      });
    }
  }

  if (bulkOptions.length > 0) {
    await Product.bulkWrite(bulkOptions);
  }
};

module.exports = router;
