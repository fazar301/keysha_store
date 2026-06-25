/**
 *
 * OrderMeta
 *
 */

import React from 'react';
import { Row, Col } from 'reactstrap';
import axios from 'axios';

import { CART_ITEM_STATUS, ROLES, API_URL } from '../../../constants';
import { formatDate } from '../../../utils/date';
import Button from '../../Common/Button';
import { ArrowBackIcon } from '../../Common/Icon';

class OrderMeta extends React.PureComponent {
  constructor(props) {
    super(props);

    // Default pickup time: sekarang + 2 jam (minimal 90 menit dari sekarang)
    const defaultTime = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const pad = n => String(n).padStart(2, '0');

    this.state = {
      showPickupForm: false,
      pickupDate: defaultTime.toISOString().split('T')[0],
      pickupTime: `${pad(defaultTime.getHours())}:${pad(defaultTime.getMinutes())}`,
      pickupVehicle: 'Motor',
      pickupLoading: false,
      pickupResult: null,
      pickupError: null
    };
  }

  handleSchedulePickup = async () => {
    const { order } = this.props;
    const { pickupDate, pickupTime, pickupVehicle } = this.state;
    const komerceOrderNo = order.shipping?.komerceOrderNo;

    if (!komerceOrderNo) {
      this.setState({ pickupError: 'Nomor order Komerce tidak ditemukan. Generate label terlebih dahulu.' });
      return;
    }

    this.setState({ pickupLoading: true, pickupError: null, pickupResult: null });

    try {
      const response = await axios.post(`${API_URL}/order/${order._id}/schedule-pickup`, {
        pickupDate,
        pickupTime,
        pickupVehicle
      });

      if (response.data.success) {
        this.setState({
          pickupResult: response.data,
          pickupLoading: false
        });
      } else {
        this.setState({ pickupError: response.data.error || 'Gagal menjadwalkan pickup', pickupLoading: false });
      }
    } catch (err) {
      this.setState({
        pickupError: err.response?.data?.error || 'Gagal menjadwalkan pickup',
        pickupLoading: false
      });
    }
  };

  render() {
    const { order, user, cancelOrder, generateLabel, retryLabel, onBack } = this.props;
    const { showPickupForm, pickupDate, pickupTime, pickupVehicle, pickupLoading, pickupResult, pickupError } = this.state;

    const isAdminOrMerchant = user?.role === ROLES.Admin || user?.role === ROLES.Merchant;
    const isAdmin = user?.role === ROLES.Admin;
    const hasAWB = order.shipping?.airwayBill;
    const hasKomerceOrderId = order.shipping?.komerceOrderId;
    const hasKomerceOrderNo = order.shipping?.komerceOrderNo;

    const handleGenerateLabel = () => {
      if (generateLabel) {
        if (hasKomerceOrderId && !hasAWB) {
          retryLabel(order._id);
        } else {
          generateLabel(order._id);
        }
      }
    };

    const isNotDelivered = order.products.filter(i => i.status === CART_ITEM_STATUS.Delivered).length < 1;

    return (
      <div className='order-meta'>
        <div className='d-flex align-items-center justify-content-between mb-3 title'>
          <h2 className='mb-0'>Detail Pesanan</h2>
          <Button variant='link' icon={<ArrowBackIcon />} size='sm' text='Kembali ke pesanan' onClick={onBack} />
        </div>

        <Row>
          <Col xs='12' md='8'>
            <Row>
              <Col xs='4'><p className='one-line-ellipsis'>ID Pesanan</p></Col>
              <Col xs='8'><span className='order-label one-line-ellipsis'>{` ${order._id}`}</span></Col>
            </Row>
            <Row>
              <Col xs='4'><p className='one-line-ellipsis'>Tanggal Pesanan</p></Col>
              <Col xs='8'><span className='order-label one-line-ellipsis'>{` ${formatDate(order.created)}`}</span></Col>
            </Row>

            {hasAWB && (
              <Row className='mt-2'>
                <Col xs='4'><p className='one-line-ellipsis'>Nomor Resi (AWB)</p></Col>
                <Col xs='8'><span className='order-label one-line-ellipsis'><code>{order.shipping.airwayBill}</code></span></Col>
              </Row>
            )}

            {isAdmin && (hasKomerceOrderNo || hasKomerceOrderId) && (
              <Row className='mt-2'>
                <Col xs='4'><p className='one-line-ellipsis'>Nomor Pesanan (Komerce)</p></Col>
                <Col xs='8'><span className='order-label one-line-ellipsis'><code>{hasKomerceOrderNo || hasKomerceOrderId}</code></span></Col>
              </Row>
            )}

            {order.shipping?.courier && (
              <Row className='mt-2'>
                <Col xs='4'><p className='one-line-ellipsis'>Kurir</p></Col>
                <Col xs='8'><span className='order-label one-line-ellipsis'>{order.shipping.courier.toUpperCase()}</span></Col>
              </Row>
            )}

            {order.shippingAddress && (
              <>
                <Row className='mt-3'><Col xs='12'><h5 className='mb-3'>Alamat Pengiriman</h5></Col></Row>
                {order.shippingAddress.fullName && (
                  <Row className='mt-2'>
                    <Col xs='4'><p className='one-line-ellipsis'>Nama Penerima</p></Col>
                    <Col xs='8'><span className='order-label one-line-ellipsis'>{order.shippingAddress.fullName}</span></Col>
                  </Row>
                )}
                {order.shippingAddress.phone && (
                  <Row className='mt-2'>
                    <Col xs='4'><p className='one-line-ellipsis'>No. Telepon</p></Col>
                    <Col xs='8'><span className='order-label one-line-ellipsis'>{order.shippingAddress.phone}</span></Col>
                  </Row>
                )}
                {order.shippingAddress.address && (
                  <Row className='mt-2'>
                    <Col xs='4'><p className='one-line-ellipsis'>Alamat</p></Col>
                    <Col xs='8'><span className='order-label one-line-ellipsis'>{order.shippingAddress.address}</span></Col>
                  </Row>
                )}
                {(order.shippingAddress.districtName || order.shippingAddress.cityName || order.shippingAddress.provinceName) && (
                  <Row className='mt-2'>
                    <Col xs='4'><p className='one-line-ellipsis'>Kecamatan/Kota/Provinsi</p></Col>
                    <Col xs='8'>
                      <span className='order-label one-line-ellipsis'>
                        {[order.shippingAddress.districtName, order.shippingAddress.cityName, order.shippingAddress.provinceName].filter(Boolean).join(', ')}
                      </span>
                    </Col>
                  </Row>
                )}
                {order.shippingAddress.postalCode && (
                  <Row className='mt-2'>
                    <Col xs='4'><p className='one-line-ellipsis'>Kode POS</p></Col>
                    <Col xs='8'><span className='order-label one-line-ellipsis'>{order.shippingAddress.postalCode}</span></Col>
                  </Row>
                )}
              </>
            )}
          </Col>

          <Col xs='12' md='4' className='text-left text-md-right'>
            <div>
              {isNotDelivered && (
                <Button size='sm' text='Batalkan Pesanan' onClick={cancelOrder} className='mr-2 mb-2' />
              )}

              {/* Generate Label */}
              {isAdminOrMerchant && order.shipping?.courier && !hasAWB && (
                <Button
                  size='sm'
                  variant='primary'
                  text={hasKomerceOrderId ? 'Coba Lagi Generate Label' : 'Generate Label'}
                  onClick={handleGenerateLabel}
                  className='mb-2'
                />
              )}

              {/* Download Label PDF */}
              {isAdminOrMerchant && hasAWB && hasKomerceOrderNo && (
                <div className='mb-2'>
                  <a
                    href={`/api/order/${order._id}/label`}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='btn btn-sm btn-outline-secondary'
                  >
                    🖨️ Download Label PDF
                  </a>
                </div>
              )}

              {/* Schedule Pickup - hanya jika sudah ada komerceOrderNo */}
              {isAdminOrMerchant && hasKomerceOrderNo && (
                <div className='mt-2'>
                  <Button
                    size='sm'
                    variant='secondary'
                    text={showPickupForm ? 'Tutup Form Pickup' : '🚚 Jadwalkan Pickup'}
                    onClick={() => this.setState({ showPickupForm: !showPickupForm, pickupResult: null, pickupError: null })}
                  />

                  {showPickupForm && (
                    <div className='mt-3 p-3 border rounded text-left' style={{ background: '#f8f9fa' }}>
                      <h6 className='mb-3'>Jadwalkan Pickup Kurir</h6>

                      <div className='form-group mb-2'>
                        <label style={{ fontSize: '13px' }}>Tanggal Pickup</label>
                        <input
                          type='date'
                          className='form-control form-control-sm'
                          value={pickupDate}
                          min={new Date().toISOString().split('T')[0]}
                          onChange={e => this.setState({ pickupDate: e.target.value })}
                        />
                      </div>

                      <div className='form-group mb-2'>
                        <label style={{ fontSize: '13px' }}>Waktu Pickup (min. 90 menit dari sekarang)</label>
                        <input
                          type='time'
                          className='form-control form-control-sm'
                          value={pickupTime}
                          onChange={e => this.setState({ pickupTime: e.target.value })}
                        />
                      </div>

                      <div className='form-group mb-3'>
                        <label style={{ fontSize: '13px' }}>Jenis Kendaraan</label>
                        <select
                          className='form-control form-control-sm'
                          value={pickupVehicle}
                          onChange={e => this.setState({ pickupVehicle: e.target.value })}
                        >
                          <option value='Motor'>🏍️ Motor (maks. 5 kg)</option>
                          <option value='Mobil'>🚗 Mobil (multi-order)</option>
                          <option value='Truk'>🚛 Truk (≥ 10 kg)</option>
                        </select>
                      </div>

                      <div className='mb-2' style={{ fontSize: '12px', color: '#666' }}>
                        <strong>Order No:</strong> <code>{hasKomerceOrderNo}</code>
                      </div>

                      {pickupError && (
                        <div className='alert alert-danger py-2 mb-2' style={{ fontSize: '13px' }}>
                          {pickupError}
                        </div>
                      )}

                      {pickupResult && (
                        <div className='alert alert-success py-2 mb-2' style={{ fontSize: '13px' }}>
                          <strong>✅ Pickup dijadwalkan!</strong><br />
                          {pickupResult.awb && <span>AWB: <code>{pickupResult.awb}</code></span>}
                        </div>
                      )}

                      <Button
                        size='sm'
                        variant='primary'
                        text={pickupLoading ? 'Menjadwalkan...' : 'Konfirmasi Pickup'}
                        onClick={this.handleSchedulePickup}
                        disabled={pickupLoading}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Simulasi status pengiriman - sandbox only */}
              {isAdminOrMerchant && hasAWB && (
                <div className='mt-3 p-3 border rounded text-left' style={{ background: '#fff3cd' }}>
                  <p className='mb-2' style={{ fontSize: '12px', fontWeight: 'bold', color: '#856404' }}>⚠️ Simulasi Status (Sandbox)</p>
                  <p className='mb-2' style={{ fontSize: '11px', color: '#856404' }}>Klik untuk update status tracking secara manual</p>
                  <div className='d-flex flex-wrap' style={{ gap: '4px' }}>
                    <Button size='sm' variant='secondary' text='📦 Dipacking' onClick={() => this.props.simulatePickup && this.props.simulatePickup(order._id, 'pickup')} className='mb-1' />
                    <Button size='sm' variant='info' text='🚚 Dalam Perjalanan' onClick={() => this.props.simulatePickup && this.props.simulatePickup(order._id, 'transit')} className='mb-1' />
                    <Button size='sm' variant='success' text='✅ Terkirim' onClick={() => this.props.simulatePickup && this.props.simulatePickup(order._id, 'delivered')} className='mb-1' />
                  </div>
                </div>
              )}
            </div>
          </Col>
        </Row>
      </div>
    );
  }
}

export default OrderMeta;
