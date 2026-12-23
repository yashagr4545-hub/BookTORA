// Deterministic test environment. Runs before test files import application modules.
// dotenv does not override variables that already exist in process.env.
process.env.NODE_ENV = 'test';
process.env.PORT = '5000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/booktora_test';
process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-with-at-least-32-characters';
process.env.STRIPE_SECRET_KEY = 'sk_test_booktora_dummy_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_booktora_dummy_secret';
process.env.DEMO_PAYMENTS_ENABLED = 'true';
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_PASSWORD = '';
// Low bcrypt cost keeps tests fast; production default is 12.
process.env.BCRYPT_ROUNDS = '4';
