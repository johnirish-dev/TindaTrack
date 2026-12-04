import { describe, expect, test } from '@jest/globals';

import { emptyForm, emptySize, oddAmount, parseQty, toProduct, type ProductForm } from '../productForm';

const noodles = (change: Partial<ProductForm> = {}): ProductForm => ({
  ...emptyForm(),
  name: ' Noodles ',
  sizes: [{ ...emptySize('piece', '1'), price: '15' }],
  ...change,
});

describe('product form', () => {
  test('reads kilos, fractions and pieces', () => {
    expect([parseQty('1/4', 'gram'), parseQty('0.25', 'gram'), parseQty('.5', 'gram'), parseQty('25', 'gram')]).toEqual([
      250, 250, 500, 25000,
    ]);
    expect([parseQty('12', 'piece'), parseQty('1.5', 'piece'), parseQty('abc', 'gram'), parseQty('1/0', 'gram')]).toEqual([
      12, null, null, null,
    ]);
  });

  test('builds a product, with the cost of the stock on hand', () => {
    const product = toProduct(noodles({ paid: '150', paidFor: '12', stock: '6' }));
    expect(product).toMatchObject({ name: 'Noodles', category: 'Other', opening: { qty: 6, paidCentavos: 7500 } });
    expect(product.units[0]).toMatchObject({ priceCentavos: 1500, isSale: true, isPurchase: false });
  });

  test('a size without a price is only for buying', () => {
    const product = toProduct(noodles({ sizes: [...noodles().sizes, emptySize('box 12', '12')] }));
    expect(product.units[1]).toMatchObject({ baseQty: 12, isSale: false, isPurchase: true });
  });

  test('loose goods need a price for 1 kilo', () => {
    const sugar = (sizes: ProductForm['sizes']) => ({ ...emptyForm('gram'), name: 'Sugar', sizes });
    const quarter = { ...emptySize('1/4 kilo', '0.25'), price: '25' };
    expect(() => toProduct(sugar([quarter]))).toThrow('1 kilo');
    expect(() => toProduct(sugar([quarter, emptySize('1 kilo', '1')]))).toThrow('1 kilo');
    expect(toProduct(sugar([quarter, { ...emptySize('1 kilo', '1'), price: '95' }])).units).toHaveLength(2);
  });

  test('clearing a price leaves the size usable for buying', () => {
    const box = { ...emptySize('box', '12'), isPurchase: false };
    expect(toProduct(noodles({ sizes: [...noodles().sizes, box] })).units[1]).toMatchObject({ isSale: false, isPurchase: true });
  });

  test('questions an amount that looks like grams typed as kilos', () => {
    const rice = (stock: string) =>
      toProduct({ ...emptyForm('gram'), name: 'Rice', stock, sizes: [{ ...emptySize('1 kilo', '1'), price: '55' }] });
    expect(oddAmount(rice('25'))).toBeNull();
    expect(oddAmount(rice('250'))).toContain('250 kilos');
  });

  test('says what is wrong', () => {
    expect(() => toProduct(noodles({ name: ' ' }))).toThrow('name');
    expect(() => toProduct(noodles({ sizes: [emptySize('piraso', '1')] }))).toThrow('price');
    expect(() => toProduct(noodles({ paid: '150' }))).toThrow('amount paid');
    expect(() => toProduct(noodles({ sizes: [...noodles().sizes, ...noodles().sizes] }))).toThrow('twice');
    const twice = [
      { ...emptySize('piraso', '1'), price: '15', barcode: '036000291452' },
      { ...emptySize('box', '12'), barcode: '0036000291452' },
    ];
    expect(() => toProduct(noodles({ sizes: twice }))).toThrow('same barcode');
  });
});
