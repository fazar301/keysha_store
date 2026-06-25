const chalk = require('chalk');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const setupDB = require('./db');
const { ROLES } = require('../constants');
const User = require('../models/user');

const args = process.argv.slice(2);
const email = args[0];
const password = args[1];

(async () => {
  try {
    if (!email || !password) {
      console.log(`${chalk.red('x')} Usage: node utils/createAdmin.js <email> <password>`);
      process.exit(1);
    }

    await setupDB();

    const existing = await User.findOne({ email });
    if (existing) {
      console.log(`${chalk.yellow('!')} Admin with email "${email}" already exists.`);
      process.exit(0);
    }

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);

    await new User({
      email,
      password: hash,
      firstName: 'Admin',
      lastName: 'Admin',
      role: ROLES.Admin
    }).save();

    console.log(`${chalk.green('✓')} Admin user created: ${email}`);
  } catch (error) {
    console.error(`${chalk.red('x')} Error: ${error.message}`);
  } finally {
    await mongoose.connection.close();
  }
})();
