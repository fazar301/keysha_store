/**
 *
 * OrderTracking
 * Komponen untuk menampilkan tracking history paket (simulasi sandbox)
 *
 */

import React from 'react';
import { Row, Col } from 'reactstrap';
import axios from 'axios';
import { API_URL } from '../../../constants';
import LoadingIndicator from '../../Common/LoadingIndicator';

class OrderTracking extends React.PureComponent {
    constructor(props) {
        super(props);
        this.state = {
            tracking: null,
            isSimulated: false,
            loading: false,
            error: null
        };
    }

    componentDidMount() {
        const { order } = this.props;
        if (order?.shipping?.airwayBill && order?.shipping?.courier) {
            this.fetchTracking();
        }
    }

    componentDidUpdate(prevProps) {
        const { order } = this.props;
        const prevShipping = prevProps.order?.shipping;
        const currShipping = order?.shipping;

        // Hanya fetch ulang jika AWB atau komerceOrderNo berubah
        if (
            currShipping?.airwayBill !== prevShipping?.airwayBill ||
            currShipping?.komerceOrderNo !== prevShipping?.komerceOrderNo
        ) {
            if (currShipping?.airwayBill && currShipping?.courier) {
                this.fetchTracking();
            }
        }
    }

    fetchTracking = async () => {
        const { order } = this.props;
        const { courier, airwayBill, komerceOrderNo } = order.shipping || {};

        if (!courier || !airwayBill) {
            this.setState({ error: 'AWB number or courier not available' });
            return;
        }

        this.setState({ loading: true, error: null });

        try {
            const params = { courier, airwayBill };
            if (komerceOrderNo) params.komerceOrderNo = komerceOrderNo;
            if (order._id) params.orderId = order._id;

            const response = await axios.get(`${API_URL}/shipping/tracking`, { params });

            if (response.data.success) {
                const trackingData = response.data.tracking;
                this.setState({
                    tracking: trackingData,
                    isSimulated: response.data.isSimulated || false,
                    loading: false
                });

                if (this.props.onStatusChange && trackingData?.summary?.status) {
                    this.props.onStatusChange(trackingData.summary.status);
                }
            } else {
                this.setState({ error: response.data.error || 'Failed to fetch tracking', loading: false });
            }
        } catch (error) {
            const errorMsg = error.response?.data?.error || 'Failed to fetch tracking information';
            this.setState({ error: errorMsg, loading: false });
        }
    };

    getStatusBadgeColor = (status) => {
        const s = (status || '').toLowerCase();
        if (s.includes('delivered') || s.includes('terkirim')) return 'success';
        if (s.includes('transit') || s.includes('perjalanan') || s.includes('shipped')) return 'info';
        if (s.includes('pickup') || s.includes('processing') || s.includes('diproses')) return 'primary';
        if (s.includes('cancel') || s.includes('batal')) return 'danger';
        return 'secondary';
    };

    render() {
        const { order } = this.props;
        const { tracking, isSimulated, loading, error } = this.state;

        if (!order?.shipping?.airwayBill) return null;

        const manifest = tracking?.manifest || [];
        const summary = tracking?.summary || {};
        const currentStatus = summary.status || order?.shipping?.trackingStatus || 'Menunggu Pickup';

        return (
            <div className='order-tracking'>
                <div className='d-flex justify-content-between align-items-center mb-3'>
                    <div className='d-flex align-items-center'>
                        <h4 className='mb-0'>Tracking Paket</h4>
                        {isSimulated && (
                            <span className='badge badge-warning ml-2' style={{ fontSize: '11px' }}>SIMULASI</span>
                        )}
                    </div>
                    <button className='btn btn-sm btn-outline-primary' onClick={this.fetchTracking} disabled={loading}>
                        {loading ? 'Memuat...' : 'Refresh'}
                    </button>
                </div>

                <div className='tracking-info mb-3'>
                    <Row>
                        <Col xs='4'><strong>Nomor Resi (AWB):</strong></Col>
                        <Col xs='8'><code>{order.shipping.airwayBill}</code></Col>
                    </Row>
                    <Row className='mt-2'>
                        <Col xs='4'><strong>Kurir:</strong></Col>
                        <Col xs='8'>{order.shipping.courier?.toUpperCase() || '-'}</Col>
                    </Row>
                    <Row className='mt-2'>
                        <Col xs='4'><strong>Status:</strong></Col>
                        <Col xs='8'>
                            <span className={`badge badge-${this.getStatusBadgeColor(currentStatus)}`}>
                                {currentStatus}
                            </span>
                        </Col>
                    </Row>
                    {summary.live_tracking_url && (
                        <Row className='mt-2'>
                            <Col xs='4'><strong>Live Tracking:</strong></Col>
                            <Col xs='8'>
                                <a href={summary.live_tracking_url} target='_blank' rel='noopener noreferrer'>
                                    Buka Link Tracking
                                </a>
                            </Col>
                        </Row>
                    )}
                </div>

                {loading && <LoadingIndicator />}

                {error && (
                    <div className='alert alert-warning'>
                        <strong>Info:</strong> {error}
                    </div>
                )}

                {manifest.length > 0 && (
                    <div className='tracking-history'>
                        <h5 className='mb-3'>
                            Riwayat Pengiriman{' '}
                            {isSimulated && <small className='text-muted'>(Simulasi)</small>}
                        </h5>
                        <div className='timeline'>
                            {manifest.map((item, index) => (
                                <div key={index} className='timeline-item'>
                                    <div className='timeline-marker'></div>
                                    <div className='timeline-content'>
                                        <div className='d-flex justify-content-between align-items-start'>
                                            <div>
                                                <strong>{item.manifest_description || '-'}</strong>
                                                {item.city_name && (
                                                    <div className='text-muted' style={{ fontSize: '12px' }}>
                                                        {item.city_name}
                                                    </div>
                                                )}
                                                <span className='badge badge-secondary mt-1'>
                                                    {item.manifest_code}
                                                </span>
                                            </div>
                                            <small className='text-muted text-right'>{item.manifest_date}</small>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {!loading && !error && manifest.length === 0 && (
                    <div className='alert alert-info'>
                        Belum ada riwayat tracking. Gunakan tombol simulasi di atas untuk update status pengiriman.
                    </div>
                )}
            </div>
        );
    }
}

export default OrderTracking;
