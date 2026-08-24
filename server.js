require('dotenv').config();
const express = require('express');
const cors = require('cors');
const auditLogRoutes = require('./routes/auditLogRoutes');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/audit-logs', auditLogRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});