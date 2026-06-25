const axios = require('axios');

const RAJAONGKIR_API_KEY = process.env.RAJAONGKIR_API_KEY || '';
// API key untuk delivery order (store order, print label) - berbeda dengan RAJAONGKIR_API_KEY
const SHIPPING_DELIVERY_API_KEY = process.env.SHIPPING_DELIVERY_API_KEY || '';
// API baru dari Komerce - migrasi dari API lama yang sudah tidak aktif
const RAJAONGKIR_BASE_URL = process.env.RAJAONGKIR_BASE_URL || 'https://rajaongkir.komerce.id';
// API untuk delivery order (tracking, label, dll)
// Gunakan sandbox untuk development, production untuk live
const USE_SANDBOX = process.env.KOMERCE_USE_SANDBOX !== 'false' && process.env.NODE_ENV !== 'production';
const KOMERCE_ORDER_API_URL = USE_SANDBOX
    ? (process.env.KOMERCE_ORDER_API_URL || 'https://api-sandbox.collaborator.komerce.id')
    : (process.env.KOMERCE_ORDER_API_URL || 'https://api.collaborator.komerce.id');

/**
 * Service untuk berinteraksi dengan API RajaOngkir (Komerce)
 */
class RajaOngkirService {
    constructor() {
        this.apiKey = RAJAONGKIR_API_KEY;
        this.baseURL = RAJAONGKIR_BASE_URL;
    }

    /**
     * Membuat request ke API RajaOngkir (Komerce)
     */
    async makeRequest(endpoint, method = 'GET', data = null) {
        try {
            const config = {
                method,
                url: `${this.baseURL}${endpoint}`,
                headers: {
                    'Key': this.apiKey,  // Case sensitive: 'Key' bukan 'key'
                    'Content-Type': 'application/json'
                }
            };

            if (data && method === 'POST') {
                config.data = data;
            }

            const response = await axios(config);

            // API Komerce menggunakan format response dengan meta dan data
            if (response.data) {
                // Cek format response dengan meta (format baru)
                if (response.data.meta) {
                    const meta = response.data.meta;

                    // Jika status success dan code 200
                    if (meta.status === 'success' && meta.code === 200) {
                        return {
                            success: true,
                            data: response.data.data || []
                        };
                    } else {
                        return {
                            success: false,
                            error: meta.message || 'API request failed'
                        };
                    }
                }

                // Jika response memiliki success: false atau code: 410
                if (response.data.success === false || response.data.code === 410) {
                    return {
                        success: false,
                        error: response.data.message || response.data.error || 'API endpoint tidak aktif. Silakan migrasi ke platform baru di https://collaborator.komerce.id'
                    };
                }

                // Jika response berhasil (format lama)
                if (response.data.success === true || response.status === 200) {
                    return {
                        success: true,
                        data: response.data.data || response.data.results || response.data
                    };
                }

                // Jika response langsung berupa array (untuk beberapa endpoint)
                if (Array.isArray(response.data)) {
                    return {
                        success: true,
                        data: response.data
                    };
                }

                // Default: anggap berhasil jika ada data
                return {
                    success: true,
                    data: response.data.data || response.data.results || response.data
                };
            }

            return {
                success: false,
                error: 'No data received from API'
            };
        } catch (error) {
            console.error('RajaOngkir API Error:', error.response?.data || error.message);
            const errorMessage = error.response?.data?.message ||
                error.response?.data?.error ||
                error.message ||
                'Failed to connect to RajaOngkir API';
            return {
                success: false,
                error: errorMessage
            };
        }
    }

    /**
     * Menghitung biaya ongkos kirim via Komerce Order API (collaborator)
     * Endpoint: /tariff/api/v1/calculate
     * Weight dalam KG, bukan gram
     */
    async getShippingCostForOrder(originId, destinationId, weightGram, courier, itemValue = 0, originPinPoint = '', destPinPoint = '') {
        const deliveryApiKey = SHIPPING_DELIVERY_API_KEY || this.apiKey;
        const weightKg = weightGram / 1000;
        try {
            const params = {
                shipper_destination_id: originId,
                receiver_destination_id: destinationId,
                weight: weightKg,
                item_value: itemValue
            };
            if (originPinPoint) params.origin_pin_point = originPinPoint;
            if (destPinPoint) params.destination_pin_point = destPinPoint;

            const config = {
                method: 'GET',
                url: `${KOMERCE_ORDER_API_URL}/tariff/api/v1/calculate`,
                headers: { 'x-api-key': deliveryApiKey },
                params
            };
            const response = await axios(config);
            console.log('[OrderCost] calculate response:', JSON.stringify(response.data).slice(0, 800));

            if (response.data?.meta?.status === 'success') {
                const data = response.data.data || {};
                // Gabungkan semua kategori (reguler, cargo, instant)
                const all = [
                    ...(data.calculate_reguler || []),
                    ...(data.calculate_cargo || []),
                    ...(data.calculate_instant || [])
                ];
                return { success: true, data: all };
            }
            return { success: false, error: response.data?.meta?.message || 'No data' };
        } catch (err) {
            console.log('[OrderCost] calculate failed:', err.response?.status, err.message);
            return { success: false, error: err.message };
        }
    }

    /**
     * Mendapatkan daftar semua provinsi
     * API Komerce endpoint: /api/v1/destination/province
     */
    async getProvinces() {
        return await this.makeRequest('/api/v1/destination/province');
    }

    /**
     * Mendapatkan daftar kota berdasarkan provinsi
     * API Komerce endpoint: /api/v1/destination/city/{province_id}
     * Menggunakan path parameter, bukan query parameter
     */
    async getCities(provinceId = null) {
        if (!provinceId) {
            return {
                success: false,
                error: 'Province ID is required'
            };
        }
        const endpoint = `/api/v1/destination/city/${provinceId}`;
        return await this.makeRequest(endpoint);
    }

    /**
     * Mendapatkan daftar district (kecamatan) berdasarkan kota
     * API Komerce endpoint: /api/v1/destination/district/{city_id}
     * Menggunakan path parameter
     */
    async getDistricts(cityId = null) {
        if (!cityId) {
            return {
                success: false,
                error: 'City ID is required'
            };
        }
        const endpoint = `/api/v1/destination/district/${cityId}`;
        return await this.makeRequest(endpoint);
    }

    /**
     * Menghitung biaya ongkos kirim berdasarkan district
     * API Komerce endpoint: /api/v1/calculate/district/domestic-cost
     * @param {Number} origin - ID district asal
     * @param {Number} destination - ID district tujuan
     * @param {Number} weight - Berat dalam gram
     * @param {String} courier - Kode kurir (bisa multiple dengan format jne:pos:tiki atau single)
     * @param {String} price - Sort by price (lowest/highest), default: lowest
     */
    async getShippingCost(origin, destination, weight, courier = 'jne:pos:tiki', price = 'lowest') {
        // Endpoint baru menggunakan form-urlencoded
        const endpoint = '/api/v1/calculate/district/domestic-cost';
        try {
            const config = {
                method: 'POST',
                url: `${this.baseURL}${endpoint}`,
                headers: {
                    'Key': this.apiKey,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                data: new URLSearchParams({
                    origin: origin.toString(),
                    destination: destination.toString(),
                    weight: weight.toString(),
                    courier: courier.toLowerCase(),
                    price: price
                }).toString()
            };

            const response = await axios(config);

            // API Komerce menggunakan format response dengan meta dan data
            if (response.data) {
                if (response.data.meta) {
                    const meta = response.data.meta;

                    if (meta.status === 'success' && meta.code === 200) {
                        return {
                            success: true,
                            data: response.data.data || []
                        };
                    } else {
                        return {
                            success: false,
                            error: meta.message || 'API request failed'
                        };
                    }
                }

                // Fallback untuk format lain
                if (response.data.success === false || response.data.code === 410) {
                    return {
                        success: false,
                        error: response.data.message || response.data.error || 'API endpoint tidak aktif'
                    };
                }

                return {
                    success: true,
                    data: response.data.data || response.data.results || response.data
                };
            }

            return {
                success: false,
                error: 'No data received from API'
            };
        } catch (error) {
            console.error('RajaOngkir Shipping Cost API Error:', error.response?.data || error.message);
            const errorMessage = error.response?.data?.message ||
                error.response?.data?.error ||
                error.message ||
                'Failed to connect to RajaOngkir API';
            return {
                success: false,
                error: errorMessage
            };
        }
    }

    /**
     * Mendapatkan history tracking AWB
     * Endpoint: rajaongkir.komerce.id/api/v1/track/waybill (POST)
     * Fallback ke simulasi jika AWB tidak valid (sandbox)
     */
    async getTrackingHistory(courier, airwayBill, komerceOrderNo = null, localStatus = null) {
        if (!airwayBill || airwayBill.trim() === '') {
            return { success: false, error: 'AWB number is required' };
        }

        const cleanAWB = airwayBill.trim();
        const courierLower = (courier || 'jne').toLowerCase().trim();

        // Coba tracking via rajaongkir.komerce.id
        try {
            // Map courier code ke nama yang diharapkan tracking API
            const courierMap = {
                'jnt': 'jnt',
                'jne': 'jne',
                'sicepat': 'sicepat',
                'ninja': 'ninja',
                'lion': 'lion',
                'sap': 'sap',
                'anteraja': 'anteraja',
                'idexpress': 'ide',
                'ide': 'ide',
                'pos': 'pos',
                'tiki': 'tiki',
                'wahana': 'wahana',
                'first': 'first'
            };
            const mappedCourier = courierMap[courierLower] || courierLower;

            console.log('Tracking AWB request:', {
                url: `${this.baseURL}/api/v1/track/waybill`,
                awb: cleanAWB,
                courier: mappedCourier
            });

            const response = await axios({
                method: 'POST',
                url: `${this.baseURL}/api/v1/track/waybill`,
                headers: { 'key': this.apiKey },
                params: { awb: cleanAWB, courier: mappedCourier }
            });

            console.log('Tracking AWB response:', JSON.stringify(response.data).slice(0, 300));

            if (response.data?.meta?.status === 'success' && response.data?.data) {
                // Normalize response ke format yang dipakai frontend
                const d = response.data.data;
                return {
                    success: true,
                    isSimulated: false,
                    data: {
                        summary: {
                            courier_code: d.summary?.courier_code || courierLower,
                            courier_name: d.summary?.courier_name || courier,
                            waybill_number: d.summary?.waybill_number || cleanAWB,
                            shipper_name: d.summary?.shipper_name || '',
                            receiver_name: d.summary?.receiver_name || '',
                            origin: d.summary?.origin || '',
                            destination: d.summary?.destination || '',
                            status: d.summary?.status || '',
                        },
                        manifest: (d.manifest || []).map(m => ({
                            manifest_code: m.manifest_code || '',
                            manifest_description: m.manifest_description || '',
                            manifest_date: `${m.manifest_date || ''} ${m.manifest_time || ''}`.trim(),
                            city_name: m.city_name || ''
                        })),
                        delivered: d.delivered || false
                    }
                };
            }
        } catch (err) {
            console.log('Tracking AWB failed, using simulation:', err.response?.status, err.response?.data?.meta?.message);
        }

        // Fallback: simulasi dari Detail Order + localStatus
        if (komerceOrderNo) {
            return await this._getSimulatedTracking(komerceOrderNo, cleanAWB, courier, localStatus);
        }

        return { success: false, error: 'AWB tidak ditemukan dan tidak ada data simulasi tersedia.' };
    }

    /**
     * Simulasi tracking menggunakan Detail Order API Komerce
     * Jika ada localStatus (dari simulate-pickup), gunakan itu sebagai override
     */
    async _getSimulatedTracking(komerceOrderNo, awb, courier, localStatus = null) {
        try {
            const deliveryApiKey = SHIPPING_DELIVERY_API_KEY || this.apiKey;
            const response = await axios({
                method: 'GET',
                url: `${KOMERCE_ORDER_API_URL}/order/api/v1/orders/detail`,
                headers: { 'x-api-key': deliveryApiKey },
                params: { order_no: komerceOrderNo }
            });

            console.log('Order detail for simulation:', JSON.stringify(response.data).slice(0, 400));

            if (response.data?.meta?.status === 'success' && response.data?.data) {
                const detail = response.data.data;
                // Prioritaskan localStatus (dari simulasi) jika ada
                const orderStatus = localStatus || detail.order_status || 'Diajukan';
                const now = new Date();

                const timeline = this._buildSimulatedTimeline(orderStatus, detail, now);

                return {
                    success: true,
                    isSimulated: true,
                    data: {
                        summary: {
                            courier_code: (courier || '').toLowerCase(),
                            courier_name: detail.shipping || courier,
                            waybill_number: awb,
                            service_code: detail.shipping_type || '',
                            shipper_name: detail.shipper_name || '',
                            receiver_name: detail.receiver_name || '',
                            origin: detail.shipper_address || '',
                            destination: detail.receiver_address || '',
                            status: orderStatus,
                            live_tracking_url: detail.live_tracking_url || null
                        },
                        manifest: timeline,
                        delivered: orderStatus.toLowerCase().includes('terkirim') || orderStatus.toLowerCase().includes('delivered')
                    }
                };
            }

            return { success: false, error: 'Order detail not found' };
        } catch (err) {
            console.error('Simulated tracking error:', err.response?.data || err.message);
            return { success: false, error: 'Gagal mengambil data simulasi tracking' };
        }
    }

    /**
     * Build timeline simulasi berdasarkan order_status dari Komerce
     */
    _buildSimulatedTimeline(orderStatus, detail, now) {
        const fmt = (d) => d.toISOString().replace('T', ' ').slice(0, 16);
        const orderCreated = detail.order_date
            ? new Date(detail.order_date.split('-').reverse().join('-'))
            : new Date(now.getTime() - 3 * 60 * 60 * 1000);
        const t1 = new Date(orderCreated.getTime() + 30 * 60 * 1000);  // +30 menit
        const t2 = new Date(orderCreated.getTime() + 60 * 60 * 1000);  // +1 jam
        const t3 = new Date(orderCreated.getTime() + 90 * 60 * 1000);  // +1.5 jam
        const s = orderStatus.toLowerCase();

        const isPacking   = s.includes('packing') || s.includes('dipacking');
        const isTransit   = s.includes('transit') || s.includes('perjalanan') || s.includes('dikirim');
        const isDelivered = s.includes('delivered') || s.includes('terkirim') || s.includes('selesai');

        const timeline = [
            {
                manifest_code: 'ORDER_CREATED',
                manifest_description: 'Order dibuat',
                manifest_date: fmt(orderCreated),
                city_name: detail.shipper_address || ''
            }
        ];

        if (isPacking || isTransit || isDelivered) {
            timeline.push({
                manifest_code: 'PACKING',
                manifest_description: 'Paket sedang dipacking oleh seller',
                manifest_date: fmt(t1),
                city_name: detail.shipper_address || ''
            });
        }

        if (isTransit || isDelivered) {
            timeline.push({
                manifest_code: 'PICKED_UP',
                manifest_description: 'Paket telah di-pickup oleh kurir',
                manifest_date: fmt(t2),
                city_name: detail.shipper_address || ''
            });
            timeline.push({
                manifest_code: 'IN_TRANSIT',
                manifest_description: 'Paket dalam perjalanan menuju tujuan',
                manifest_date: fmt(t3),
                city_name: ''
            });
        }

        if (isDelivered) {
            timeline.push({
                manifest_code: 'DELIVERED',
                manifest_description: `Paket telah diterima oleh ${detail.receiver_name || 'penerima'}`,
                manifest_date: fmt(now),
                city_name: detail.receiver_address || ''
            });
        }

        // Terbaru di atas
        return timeline.reverse();
    }

    /**
     * Store Order ke Komerce
     * API Komerce endpoint: /order/api/v1/orders/store
     * @param {Object} orderData - Data order untuk disimpan
     */
    async storeOrder(orderData) {
        const endpoint = '/order/api/v1/orders/store';

        try {
            // Gunakan SHIPPING_DELIVERY_API_KEY untuk store order
            const deliveryApiKey = SHIPPING_DELIVERY_API_KEY || this.apiKey;

            if (!deliveryApiKey) {
                return {
                    success: false,
                    error: 'SHIPPING_DELIVERY_API_KEY is required for store order. Please set it in environment variables.'
                };
            }

            const config = {
                method: 'POST',
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                headers: {
                    'x-api-key': deliveryApiKey,
                    'Content-Type': 'application/json'
                },
                data: orderData
            };

            console.log('Store Order request:', {
                endpoint: config.url,
                isSandbox: USE_SANDBOX,
                apiUrl: KOMERCE_ORDER_API_URL,
                nodeEnv: process.env.NODE_ENV,
                data: orderData
            });

            const response = await axios(config);

            // API Komerce menggunakan format response dengan meta dan data
            if (response.data) {
                if (response.data.meta) {
                    const meta = response.data.meta;

                    // Success code bisa 200 atau 201 sesuai dokumentasi (201 untuk create order)
                    if (meta.status === 'success' && (meta.code === 200 || meta.code === 201)) {
                        return {
                            success: true,
                            data: response.data.data || {}
                        };
                    } else {
                        return {
                            success: false,
                            error: meta.message || 'API request failed'
                        };
                    }
                }

                return {
                    success: true,
                    data: response.data.data || response.data
                };
            }

            return {
                success: false,
                error: 'No data received from API'
            };
        } catch (error) {
            console.error('RajaOngkir Store Order API Error:', {
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                isSandbox: USE_SANDBOX,
                error: error.response?.data || error.message,
                status: error.response?.status
            });

            // Handle specific error cases
            let errorMessage = error.response?.data?.meta?.message ||
                error.response?.data?.error ||
                error.response?.data?.data ||
                error.message ||
                'Failed to store order to RajaOngkir API';

            // Check for insufficient balance error
            if (error.response?.data?.data === 'Insufficent Balance' ||
                error.response?.data?.meta?.message?.toLowerCase().includes('balance') ||
                errorMessage.toLowerCase().includes('insufficient') ||
                errorMessage.toLowerCase().includes('balance')) {

                // Jika menggunakan sandbox, berikan informasi yang berbeda
                if (USE_SANDBOX) {
                    errorMessage = 'Saldo Komerce tidak mencukupi. Meskipun menggunakan sandbox, API Komerce masih memvalidasi saldo. Silakan: 1) Top up saldo di dashboard Komerce sandbox, atau 2) Pastikan menggunakan sandbox API key yang benar, atau 3) Hubungi support Komerce untuk informasi saldo sandbox.';
                } else {
                    errorMessage = 'Saldo Komerce tidak mencukupi untuk membuat order. Silakan top up saldo terlebih dahulu melalui dashboard Komerce.';
                }
            }

            return {
                success: false,
                error: errorMessage,
                isSandbox: USE_SANDBOX,
                apiUrl: KOMERCE_ORDER_API_URL
            };
        }
    }

    /**
     * Print Label Order untuk mendapatkan AWB
     * API Komerce endpoint: /order/api/v1/orders/print-label
     * @param {String} orderNo - Order number dari Komerce (dari store order response)
     * @param {String} page - Format label (page_1, page_2, page_4, page_5, page_6)
     */
    async printLabel(orderNo, page = 'page_5') {
        const endpoint = '/order/api/v1/orders/print-label';

        try {
            // Gunakan SHIPPING_DELIVERY_API_KEY untuk print label
            const deliveryApiKey = SHIPPING_DELIVERY_API_KEY || this.apiKey;

            if (!deliveryApiKey) {
                return {
                    success: false,
                    error: 'SHIPPING_DELIVERY_API_KEY is required for print label. Please set it in environment variables.'
                };
            }

            // Gunakan query parameter sesuai dokumentasi
            const config = {
                method: 'POST',
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                headers: {
                    'x-api-key': deliveryApiKey,
                    'Content-Type': 'application/json'
                },
                params: {
                    order_no: orderNo,
                    page: page
                }
            };

            console.log('Print Label request:', { 
                endpoint: config.url, 
                orderNo, 
                page,
                params: config.params,
                isSandbox: USE_SANDBOX
            });

            const response = await axios(config);

            console.log('Print Label response:', {
                status: response.status,
                data: response.data
            });

            // API Komerce menggunakan format response dengan meta dan data
            if (response.data) {
                if (response.data.meta) {
                    const meta = response.data.meta;

                    if (meta.status === 'success' && meta.code === 200) {
                        return {
                            success: true,
                            data: response.data.data || {}
                        };
                    } else {
                        // Berikan error message yang lebih detail
                        const errorMsg = meta.message || 'API request failed';
                        console.error('Print Label failed:', {
                            code: meta.code,
                            status: meta.status,
                            message: errorMsg,
                            orderNo: orderNo
                        });
                        return {
                            success: false,
                            error: errorMsg,
                            code: meta.code,
                            details: response.data.data || null
                        };
                    }
                }

                // Fallback untuk format response lain
                if (response.data.success === false || response.data.error) {
                    console.error('Print Label failed (fallback):', response.data);
                    return {
                        success: false,
                        error: response.data.error || response.data.message || 'Failed to print label',
                        details: response.data.data || null
                    };
                }

                return {
                    success: true,
                    data: response.data.data || response.data
                };
            }

            return {
                success: false,
                error: 'No data received from API'
            };
        } catch (error) {
            console.error('RajaOngkir Print Label API Error:', {
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                orderNo: orderNo,
                page: page,
                status: error.response?.status,
                statusText: error.response?.statusText,
                data: error.response?.data,
                message: error.message
            });
            
            // Extract error message dengan lebih detail
            let errorMessage = 'Failed to print label from RajaOngkir API';
            
            if (error.response?.data) {
                if (error.response.data.meta?.message) {
                    errorMessage = error.response.data.meta.message;
                } else if (error.response.data.error) {
                    errorMessage = error.response.data.error;
                } else if (error.response.data.message) {
                    errorMessage = error.response.data.message;
                } else if (typeof error.response.data === 'string') {
                    errorMessage = error.response.data;
                }
            } else if (error.message) {
                errorMessage = error.message;
            }
            
            return {
                success: false,
                error: errorMessage,
                details: error.response?.data || null,
                status: error.response?.status
            };
        }
    }

    /**
     * Schedule Pickup Order
     * API Komerce endpoint: /order/api/v1/pickup/request
     * @param {String} orderNo - Order number dari Komerce
     * @param {String} pickupDate - Tanggal pickup (YYYY-MM-DD)
     * @param {String} pickupTime - Waktu pickup (HH:MM)
     * @param {String} pickupVehicle - Jenis kendaraan (Motor/Mobil/Truk)
     */
    async schedulePickup(orderNo, pickupDate, pickupTime, pickupVehicle = 'Motor') {
        const endpoint = '/order/api/v1/pickup/request';

        try {
            // Gunakan SHIPPING_DELIVERY_API_KEY untuk schedule pickup
            const deliveryApiKey = SHIPPING_DELIVERY_API_KEY || this.apiKey;

            if (!deliveryApiKey) {
                return {
                    success: false,
                    error: 'SHIPPING_DELIVERY_API_KEY is required for schedule pickup. Please set it in environment variables.'
                };
            }

            const config = {
                method: 'POST',
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                headers: {
                    'x-api-key': deliveryApiKey,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                data: {
                    pickup_date: pickupDate,
                    pickup_time: pickupTime,
                    pickup_vehicle: pickupVehicle,
                    orders: [
                        {
                            order_no: orderNo
                        }
                    ]
                }
            };

            console.log('Schedule Pickup request:', {
                endpoint: config.url,
                orderNo: orderNo,
                pickupDate: pickupDate,
                pickupTime: pickupTime,
                pickupVehicle: pickupVehicle,
                isSandbox: USE_SANDBOX
            });

            const response = await axios(config);

            console.log('Schedule Pickup response:', {
                status: response.status,
                data: response.data
            });

            // API Komerce menggunakan format response dengan meta dan data
            if (response.data) {
                if (response.data.meta) {
                    const meta = response.data.meta;

                    if (meta.status === 'success' && (meta.code === 200 || meta.code === 201)) {
                        // Cek status dari data array
                        const pickupData = Array.isArray(response.data.data) ? response.data.data[0] : response.data.data;
                        
                        if (pickupData && pickupData.status === 'success') {
                            return {
                                success: true,
                                data: pickupData,
                                awb: pickupData.awb || null
                            };
                        } else {
                            // Pickup request dibuat tapi status failed
                            return {
                                success: false,
                                error: `Pickup request failed for order ${orderNo}`,
                                details: pickupData || response.data.data
                            };
                        }
                    } else {
                        return {
                            success: false,
                            error: meta.message || 'Failed to schedule pickup',
                            code: meta.code,
                            details: response.data.data || null
                        };
                    }
                }

                // Fallback untuk format response lain
                if (response.data.success === false || response.data.error) {
                    return {
                        success: false,
                        error: response.data.error || response.data.message || 'Failed to schedule pickup',
                        details: response.data.data || null
                    };
                }

                return {
                    success: true,
                    data: response.data.data || response.data
                };
            }

            return {
                success: false,
                error: 'No data received from API'
            };
        } catch (error) {
            console.error('RajaOngkir Schedule Pickup API Error:', {
                url: `${KOMERCE_ORDER_API_URL}${endpoint}`,
                orderNo: orderNo,
                status: error.response?.status,
                statusText: error.response?.statusText,
                data: error.response?.data,
                message: error.message
            });

            let errorMessage = 'Failed to schedule pickup from RajaOngkir API';

            if (error.response?.data) {
                if (error.response.data.meta?.message) {
                    errorMessage = error.response.data.meta.message;
                } else if (error.response.data.error) {
                    errorMessage = error.response.data.error;
                } else if (error.response.data.message) {
                    errorMessage = error.response.data.message;
                } else if (typeof error.response.data === 'string') {
                    errorMessage = error.response.data;
                }
            } else if (error.message) {
                errorMessage = error.message;
            }

            return {
                success: false,
                error: errorMessage,
                details: error.response?.data || null,
                status: error.response?.status
            };
        }
    }
}

module.exports = new RajaOngkirService();

