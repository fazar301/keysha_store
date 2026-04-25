/**
 *
 * AddProduct
 *
 */

import React from 'react';

import { Row, Col } from 'reactstrap';

import { ROLES } from '../../../constants';
import Input from '../../Common/Input';
import Switch from '../../Common/Switch';
import Button from '../../Common/Button';
import SelectOption from '../../Common/SelectOption';

const taxableSelect = [
  { value: 1, label: 'Yes' },
  { value: 0, label: 'No' }
];
const sizesSelect = [
  { value: 'XS', label: 'XS' },
  { value: 'S', label: 'S' },
  { value: 'M', label: 'M' },
  { value: 'L', label: 'L' },
  { value: 'XL', label: 'XL' }
];

const AddProduct = props => {
  const {
    user,
    productFormData,
    formErrors,
    productChange,
    addProduct,
    brands,
    image
  } = props;

  const handleSubmit = event => {
    event.preventDefault();
    addProduct();
  };

  return (
    <div className='add-product'>
      <form onSubmit={handleSubmit} noValidate>
        <Row>
          <Col xs='12' lg='6'>
            <Input
              type={'text'}
              error={formErrors['sku']}
              label={'Sku'}
              name={'sku'}
              placeholder={'Product Sku'}
              value={productFormData.sku}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' lg='6'>
            <Input
              type={'text'}
              error={formErrors['name']}
              label={'Name'}
              name={'name'}
              placeholder={'Product Name'}
              value={productFormData.name}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' md='12'>
            <Input
              type={'textarea'}
              error={formErrors['description']}
              label={'Description'}
              name={'description'}
              placeholder={'Product Description'}
              value={productFormData.description}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' lg='6'>
            <Input
              type={'number'}
              error={formErrors['quantity']}
              label={'Quantity'}
              name={'quantity'}
              decimals={false}
              placeholder={'Product Quantity'}
              value={productFormData.quantity}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' lg='6'>
            <Input
              type={'number'}
              error={formErrors['price']}
              label={'Price'}
              name={'price'}
              min={1}
              placeholder={'Product Price'}
              value={productFormData.price}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' md='12'>
            <SelectOption
              error={formErrors['taxable']}
              label={'Taxable'}
              name={'taxable'}
              options={taxableSelect}
              value={productFormData.taxable}
              handleSelectChange={value => {
                productChange('taxable', value);
              }}
            />
          </Col>
          <Col xs='12' md='12'>
            <SelectOption
              disabled={user.role === ROLES.Merchant}
              error={formErrors['brand']}
              name={'brand'}
              label={'Select Brand'}
              value={
                user.role === ROLES.Merchant ? brands[1] : productFormData.brand
              }
              options={brands}
              handleSelectChange={value => {
                productChange('brand', value);
              }}
            />
          </Col>
          <Col xs='12' md='12'>
            <Input
              type={'file'}
              error={formErrors['file']}
              name={'image'}
              label={'file'}
              placeholder={'Please Upload Image'}
              value={image}
              onInputChange={(name, value) => {
                productChange(name, value);
              }}
            />
          </Col>
          <Col xs='12' md='12'>
            <SelectOption
              error={formErrors['sizes']}
              label={'Sizes (optional)'}
              multi={true}
              name={'sizes'}
              options={sizesSelect}
              value={productFormData.sizes}
              handleSelectChange={value => {
                productChange('sizes', value);
                // Initialize sizeStock for selected sizes
                if (value && value.length > 0) {
                  const currentSizeStock = productFormData.sizeStock || {};
                  const newSizeStock = {};
                  value.forEach(size => {
                    const sizeValue = size.value || size;
                    newSizeStock[sizeValue] = currentSizeStock[sizeValue] || productFormData.quantity || 0;
                  });
                  productChange('sizeStock', newSizeStock);
                } else {
                  productChange('sizeStock', {});
                }
              }}
            />
          </Col>
          {productFormData.sizes && productFormData.sizes.length > 0 && (
            <Col xs='12' md='12'>
              <div className='size-stock-section'>
                <label className='form-label'>Stock per Ukuran</label>
                <Row>
                  {productFormData.sizes.map((size, index) => {
                    const sizeValue = size.value || size;
                    const sizeLabel = size.label || size;
                    const currentStock = (productFormData.sizeStock && productFormData.sizeStock[sizeValue]) || productFormData.quantity || 0;
                    return (
                      <Col xs='12' sm='6' md='4' key={index} className='mb-3'>
                        <Input
                          type={'number'}
                          error={formErrors[`sizeStock.${sizeValue}`]}
                          label={`Stock ${sizeLabel}`}
                          name={`sizeStock.${sizeValue}`}
                          decimals={false}
                          placeholder={`Stock untuk ${sizeLabel}`}
                          value={currentStock}
                          onInputChange={(name, value) => {
                            const currentSizeStock = productFormData.sizeStock || {};
                            const newSizeStock = {
                              ...currentSizeStock,
                              [sizeValue]: parseInt(value) || 0
                            };
                            productChange('sizeStock', newSizeStock);
                            // Update general quantity to sum of all size stocks
                            const totalStock = Object.values(newSizeStock).reduce((sum, stock) => sum + (parseInt(stock) || 0), 0);
                            productChange('quantity', totalStock);
                          }}
                        />
                      </Col>
                    );
                  })}
                </Row>
              </div>
            </Col>
          )}
          <Col xs='12' md='12' className='my-2'>
            <Switch
              id={'active-product'}
              name={'isActive'}
              label={'Active?'}
              checked={productFormData.isActive}
              toggleCheckboxChange={value => productChange('isActive', value)}
            />
          </Col>
        </Row>
        <hr />
        <div className='add-product-actions'>
          <Button type='submit' text='Add Product' />
        </div>
      </form>
    </div>
  );
};

export default AddProduct;
