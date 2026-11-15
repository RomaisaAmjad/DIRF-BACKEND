const express = require('express');
const cors = require('cors');
const router = require('./routes/index');
const errorHandler = require('./middlewares/global-error-handler.middleware');
const notFoundHandler = require('./middlewares/global-route-not-found.middleware');

const app = express();
app.use(cors());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/api/v1', router);
app.use('/api', router);
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;