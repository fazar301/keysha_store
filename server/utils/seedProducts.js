const chalk = require('chalk');
const mongoose = require('mongoose');

const setupDB = require('./db');
const Product = require('../models/product');
const Brand = require('../models/brand');
const Category = require('../models/category');

const SIZES_PAKAIAN = ['S', 'M', 'L', 'XL', 'XXL'];
const SIZES_ANAK = ['2-3 Tahun', '4-5 Tahun', '6-7 Tahun', '8-9 Tahun', '10-11 Tahun'];
const SIZES_CELANA = ['28', '30', '32', '34', '36'];

const makeSizeStock = (sizes, totalQty) => {
  const perSize = Math.floor(totalQty / sizes.length);
  const stock = {};
  sizes.forEach(s => { stock[s] = perSize; });
  return stock;
};

const products = [
  // ATASAN PRIA
  { name: 'Kemeja Flannel Pria Lengan Panjang', description: 'Kemeja flannel premium bahan tebal dan hangat, cocok untuk aktivitas outdoor maupun casual sehari-hari.', price: 189000, quantity: 50, imageUrl: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=600', categoryName: 'Atasan Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Kaos Polos Oversize Pria', description: 'Kaos oversize bahan cotton combed 30s, lembut dan nyaman dipakai sehari-hari.', price: 99000, quantity: 120, imageUrl: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=600', categoryName: 'Atasan Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Kemeja Oxford Pria Slim Fit', description: 'Kemeja oxford slim fit bahan katun premium, cocok untuk kerja maupun acara semi formal.', price: 219000, quantity: 45, imageUrl: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600', categoryName: 'Atasan Pria', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Polo Shirt Pria Lengan Pendek', description: 'Polo shirt bahan lacoste premium, nyaman dan stylish untuk berbagai kesempatan.', price: 159000, quantity: 80, imageUrl: 'https://images.unsplash.com/photo-1586363104862-3a5e2ab60d99?w=600', categoryName: 'Atasan Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Sweater Rajut Pria', description: 'Sweater rajut tebal bahan wool blend, hangat dan stylish untuk musim dingin.', price: 299000, quantity: 35, imageUrl: 'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=600', categoryName: 'Atasan Pria', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Hoodie Pria Fleece', description: 'Hoodie bahan fleece tebal dengan kantong depan, cocok untuk santai dan olahraga ringan.', price: 249000, quantity: 60, imageUrl: 'https://images.unsplash.com/photo-1556821840-3a63f15732ce?w=600', categoryName: 'Atasan Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },

  // BAWAHAN PRIA
  { name: 'Celana Chino Slim Fit Pria', description: 'Celana chino slim fit berbahan katun stretch, tersedia berbagai pilihan warna.', price: 259000, quantity: 60, imageUrl: 'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=600', categoryName: 'Bawahan Pria', brandName: 'Elfs Shop', sizes: SIZES_CELANA },
  { name: 'Celana Jogger Pria', description: 'Celana jogger bahan fleece tebal dengan tali pinggang, cocok untuk olahraga dan santai.', price: 179000, quantity: 75, imageUrl: 'https://images.unsplash.com/photo-1552902865-b72c031ac5ea?w=600', categoryName: 'Bawahan Pria', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Celana Jeans Pria Slim', description: 'Celana jeans slim fit bahan denim premium, nyaman dan tahan lama.', price: 329000, quantity: 50, imageUrl: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600', categoryName: 'Bawahan Pria', brandName: 'Erigo', sizes: SIZES_CELANA },
  { name: 'Celana Pendek Cargo Pria', description: 'Celana pendek cargo bahan ripstop, banyak kantong dan cocok untuk outdoor.', price: 199000, quantity: 55, imageUrl: 'https://images.unsplash.com/photo-1591195853828-11db59a44f43?w=600', categoryName: 'Bawahan Pria', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },

  // JAKET PRIA
  { name: 'Jaket Bomber Pria', description: 'Jaket bomber bahan parasut anti angin dengan lapisan fleece, desain modern dan stylish.', price: 349000, quantity: 40, imageUrl: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600', categoryName: 'Jaket Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Jaket Denim Pria', description: 'Jaket denim klasik bahan cotton denim tebal, cocok untuk tampilan casual.', price: 389000, quantity: 30, imageUrl: 'https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=600', categoryName: 'Jaket Pria', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Jaket Windbreaker Pria', description: 'Jaket windbreaker ringan anti angin dan tahan air ringan, cocok untuk aktivitas outdoor.', price: 279000, quantity: 45, imageUrl: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=600', categoryName: 'Jaket Pria', brandName: 'Erigo', sizes: SIZES_PAKAIAN },

  // ATASAN WANITA
  { name: 'Blouse Wanita Lengan Panjang', description: 'Blouse wanita bahan sifon premium, elegan dan nyaman dipakai ke kantor maupun acara.', price: 159000, quantity: 55, imageUrl: 'https://images.unsplash.com/photo-1564257631407-4deb1f99d992?w=600', categoryName: 'Atasan Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Kaos Crop Top Wanita', description: 'Crop top bahan cotton ribbed, cocok dipadukan dengan celana high waist maupun rok.', price: 89000, quantity: 90, imageUrl: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=600', categoryName: 'Atasan Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Kemeja Wanita Motif Bunga', description: 'Kemeja wanita motif floral bahan rayon lembut, tampil segar dan feminin.', price: 179000, quantity: 50, imageUrl: 'https://images.unsplash.com/photo-1485462537746-965f33f7f6a7?w=600', categoryName: 'Atasan Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Cardigan Rajut Wanita', description: 'Cardigan rajut tebal dengan desain oversized, cocok untuk musim hujan dan tampilan kasual.', price: 279000, quantity: 35, imageUrl: 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=600', categoryName: 'Atasan Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Tank Top Wanita Basic', description: 'Tank top basic bahan cotton spandex, nyaman dan cocok untuk berbagai outfit.', price: 69000, quantity: 100, imageUrl: 'https://images.unsplash.com/photo-1594938298603-c8148c4b4f7f?w=600', categoryName: 'Atasan Wanita', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },

  // BAWAHAN WANITA
  { name: 'Celana Kulot Wanita', description: 'Celana kulot bahan katun linen, nyaman dan stylish untuk berbagai kesempatan.', price: 199000, quantity: 65, imageUrl: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?w=600', categoryName: 'Bawahan Wanita', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Rok Midi Pleated Wanita', description: 'Rok midi pleated bahan polyester, tampil feminin dan modis untuk berbagai acara.', price: 169000, quantity: 50, imageUrl: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=600', categoryName: 'Bawahan Wanita', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Celana Jeans Wanita High Waist', description: 'Celana jeans high waist bahan denim stretch, menonjolkan lekuk tubuh dengan nyaman.', price: 299000, quantity: 55, imageUrl: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=600', categoryName: 'Bawahan Wanita', brandName: 'Zara Local', sizes: SIZES_CELANA },
  { name: 'Rok Mini Denim Wanita', description: 'Rok mini denim bahan jeans premium, tampil kasual dan trendi.', price: 149000, quantity: 45, imageUrl: 'https://images.unsplash.com/photo-1591295853828-11db59a44f43?w=600', categoryName: 'Bawahan Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },

  // DRESS & OUTER WANITA
  { name: 'Dress Midi Floral Wanita', description: 'Dress midi motif bunga bahan rayon lembut, cocok untuk acara kasual maupun semi formal.', price: 229000, quantity: 45, imageUrl: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=600', categoryName: 'Dress & Outer Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Dress Casual Wanita Polos', description: 'Dress casual bahan jersey stretch, nyaman dipakai seharian dan mudah dipadukan.', price: 189000, quantity: 60, imageUrl: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=600', categoryName: 'Dress & Outer Wanita', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Outer Blazer Wanita', description: 'Blazer wanita bahan scuba premium, tampil profesional dan elegan untuk kerja maupun acara.', price: 359000, quantity: 30, imageUrl: 'https://images.unsplash.com/photo-1548624313-0396c75e4b1a?w=600', categoryName: 'Dress & Outer Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Jumpsuit Wanita Casual', description: 'Jumpsuit casual bahan katun linen, praktis dan stylish untuk tampilan sehari-hari.', price: 259000, quantity: 35, imageUrl: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=600', categoryName: 'Dress & Outer Wanita', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },

  // PAKAIAN MUSLIM
  { name: 'Gamis Syari Wanita', description: 'Gamis syari bahan wolfis premium, adem dan tidak mudah kusut, cocok untuk acara formal.', price: 319000, quantity: 40, imageUrl: 'https://images.unsplash.com/photo-1607748862156-7c548e7e98f4?w=600', categoryName: 'Pakaian Muslim', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },
  { name: 'Kemeja Koko Pria', description: 'Kemeja koko bahan katun premium, nyaman dipakai untuk sholat maupun acara keagamaan.', price: 199000, quantity: 55, imageUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600', categoryName: 'Pakaian Muslim', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Tunik Wanita Motif Batik', description: 'Tunik wanita motif batik modern bahan katun, cocok untuk kerja maupun acara semi formal.', price: 239000, quantity: 45, imageUrl: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=600', categoryName: 'Pakaian Muslim', brandName: 'Zara Local', sizes: SIZES_PAKAIAN },

  // PAKAIAN ANAK
  { name: 'Kaos Anak Motif Kartun', description: 'Kaos anak bahan cotton combed 30s, lembut di kulit dan motif kartun yang lucu.', price: 79000, quantity: 100, imageUrl: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?w=600', categoryName: 'Pakaian Anak', brandName: 'Erigo', sizes: SIZES_ANAK },
  { name: 'Dress Anak Perempuan', description: 'Dress anak perempuan bahan katun lembut, desain lucu dan nyaman untuk aktivitas sehari-hari.', price: 119000, quantity: 70, imageUrl: 'https://images.unsplash.com/photo-1518831959646-742c3a14ebf7?w=600', categoryName: 'Pakaian Anak', brandName: 'Zara Local', sizes: SIZES_ANAK },
  { name: 'Setelan Anak Laki-laki', description: 'Setelan kaos dan celana anak laki-laki bahan cotton, nyaman dan mudah bergerak.', price: 139000, quantity: 60, imageUrl: 'https://images.unsplash.com/photo-1471286174890-9c112ffca5b4?w=600', categoryName: 'Pakaian Anak', brandName: 'Erigo', sizes: SIZES_ANAK },

  // PAKAIAN OLAHRAGA
  { name: 'Jersey Olahraga Pria Drifit', description: 'Jersey olahraga bahan drifit anti keringat, ringan dan cepat kering untuk aktivitas fisik.', price: 149000, quantity: 70, imageUrl: 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=600', categoryName: 'Pakaian Olahraga', brandName: 'Erigo', sizes: SIZES_PAKAIAN },
  { name: 'Celana Training Wanita', description: 'Celana training wanita bahan spandex 4-way stretch, nyaman untuk yoga, gym, dan lari.', price: 229000, quantity: 50, imageUrl: 'https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=600', categoryName: 'Pakaian Olahraga', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Sports Bra Wanita', description: 'Sports bra bahan spandex dengan padding, nyaman dan supportif untuk olahraga intensitas sedang.', price: 129000, quantity: 65, imageUrl: 'https://images.unsplash.com/photo-1571945153237-4929e783af4a?w=600', categoryName: 'Pakaian Olahraga', brandName: 'Elfs Shop', sizes: SIZES_PAKAIAN },
  { name: 'Jaket Running Pria', description: 'Jaket running bahan polyester ringan, reflektif dan tahan angin untuk lari malam.', price: 269000, quantity: 40, imageUrl: 'https://images.unsplash.com/photo-1539794830467-1f1755804d13?w=600', categoryName: 'Pakaian Olahraga', brandName: 'Erigo', sizes: SIZES_PAKAIAN }
];

const brandNames = [...new Set(products.map(p => p.brandName))];
const categoryNames = [...new Set(products.map(p => p.categoryName))];

const seedProducts = async () => {
  try {
    console.log(`${chalk.blue('✓')} ${chalk.blue('Product seeder started')}`);

    const categoryMap = {};
    for (const name of categoryNames) {
      let cat = await Category.findOne({ name });
      if (!cat) cat = await new Category({ name, description: name, isActive: true }).save();
      categoryMap[name] = cat._id;
    }
    console.log(`${chalk.green('✓')} ${chalk.green('Categories ready.')}`);

    const brandMap = {};
    for (const name of brandNames) {
      let brand = await Brand.findOne({ name });
      if (!brand) brand = await new Brand({ name, description: name, isActive: true }).save();
      brandMap[name] = brand._id;
    }
    console.log(`${chalk.green('✓')} ${chalk.green('Brands ready.')}`);

    let inserted = 0;
    for (const p of products) {
      const exists = await Product.findOne({ name: p.name });
      if (!exists) {
        const sizeStock = p.sizes && p.sizes.length > 0
          ? makeSizeStock(p.sizes, p.quantity)
          : {};

        const product = await new Product({
          sku: p.name.replace(/\s+/g, '-').toUpperCase().slice(0, 10),
          name: p.name,
          description: p.description,
          price: p.price,
          quantity: p.quantity,
          imageUrl: p.imageUrl,
          taxable: false,
          isActive: true,
          sizes: p.sizes || [],
          sizeStock,
          brand: brandMap[p.brandName],
          category: categoryMap[p.categoryName]
        }).save();
        await Category.updateOne({ _id: categoryMap[p.categoryName] }, { $addToSet: { products: product._id } });
        inserted++;
      }
    }
    console.log(`${chalk.green('✓')} ${chalk.green(`${inserted} products seeded.`)}`);
  } catch (error) {
    console.log(`${chalk.red('x')} ${chalk.red('Error while seeding products')}`);
    console.log(error);
  } finally {
    await mongoose.connection.close();
    console.log(`${chalk.blue('✓')} ${chalk.blue('Database connection closed!')}`);
  }
};

(async () => {
  try {
    await setupDB();
    await seedProducts();
  } catch (error) {
    console.error(`Error initializing database: ${error.message}`);
  }
})();
