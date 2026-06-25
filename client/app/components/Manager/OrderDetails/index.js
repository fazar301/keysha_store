/**
 *
 * OrderDetails
 *
 */

import React from 'react';

import { Row, Col } from 'reactstrap';

import OrderMeta from '../OrderMeta';
import OrderItems from '../OrderItems';
import OrderSummary from '../OrderSummary';
import OrderTracking from '../OrderTracking';

class OrderDetails extends React.PureComponent {
  constructor(props) {
    super(props);
    this.state = {
      trackingStatus: null
    };
    this.trackingRef = React.createRef();
  }

  handleTrackingStatusChange = (status) => {
    this.setState({ trackingStatus: status });
    // Update order status in database based on tracking status
    if (status && this.props.order?._id) {
      this.props.updateOrderTrackingStatus(this.props.order._id, status);
    }
  };

  render() {
    const { order, user, cancelOrder, updateOrderItemStatus, generateLabel, retryLabel, simulatePickup, onBack, updateOrderTrackingStatus } = this.props;
    const { trackingStatus } = this.state;
    
    return (
      <div className='order-details'>
        <Row>
          <Col xs='12' md='12'>
            <OrderMeta
              order={order}
              user={user}
              cancelOrder={cancelOrder}
              generateLabel={generateLabel}
              retryLabel={retryLabel}
              simulatePickup={simulatePickup}
              onBack={onBack}
            />
          </Col>
        </Row>
        <Row className='mt-5'>
          <Col xs='12' lg='8'>
            <OrderItems
              order={order}
              user={user}
              updateOrderItemStatus={updateOrderItemStatus}
              trackingStatus={trackingStatus}
            />
            {order?.shipping?.airwayBill && (
              <div className='mt-4'>
                <OrderTracking 
                  ref={this.trackingRef}
                  order={order} 
                  onStatusChange={this.handleTrackingStatusChange}
                />
              </div>
            )}
          </Col>
          <Col xs='12' lg='4' className='mt-5 mt-lg-0'>
            <OrderSummary order={order} />
          </Col>
        </Row>
      </div>
    );
  }
}

export default OrderDetails;
