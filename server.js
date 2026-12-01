require('dotenv').config();
require('./utils/auth-jwt.util').assertAuthSecretConfigured();
require('./utils/consent-jwt.util').assertConsentSecretConfigured();
// Initialize database (loads models and runs sequelize.authenticate in database/models/index.js)
require('./database/models');
const app = require('./app');

const configuredPort = Number(process.env.PORT);
const PORT = configuredPort && configuredPort !== 5000 ? configuredPort : 5001;

if (configuredPort === 5000) {
  console.warn('Port 5000 is reserved for another local service; using port 5001.');
}

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
