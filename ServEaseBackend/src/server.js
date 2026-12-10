const os = require('os');
const config = require('./config'); // loads .env and checks required values

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const apiRoutes = require('./routes/api_routes');
const passwordResetRoutes = require('./routes/passwordreset_routes');
const ApiError = require('./utils/api_error');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = config.clientOrigin.split(',').map((o) => o.trim());
if (config.nodeEnv !== 'production') {
  app.use((req, res, next) => {
    console.log(`[in] ${req.method} ${req.originalUrl} from ${req.ip}`);
    next();
  });
}
app.use(helmet());
app.use(cors({ origin: allowedOrigins }));
app.use(
  express.json({
    limit: '1mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
if (config.nodeEnv !== 'production') app.use(morgan('dev'));
app.use('/api/auth', passwordResetRoutes);
app.use('/api', apiRoutes); // /auth, /users, /providers (+ /requests), /service-requests
app.use('/api/admin', require('./routes/admin_routes'));
app.use((req, res, next) => {
  next(new ApiError(404, `Cannot ${req.method} ${req.originalUrl}`));
});
app.use(errorHandler);

const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);

if (require.main === module) {
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`ServEase API running at https://servease-vvgp.onrender.com/`);
    console.log(`  Android emulator : http://10.0.2.2:${config.port}/api`);
    lanAddresses().forEach((ip) => console.log(`  Phone on Wi-Fi   : http://${ip}:${config.port}/api`));
    console.log(`  Health check     : add /health to any of the above`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${config.port} is already in use. Stop the other process, or set PORT in .env ` +
          '(and update BASE_URL in the app). On macOS, port 5000 is used by AirPlay Receiver.'
      );
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}

module.exports = app;