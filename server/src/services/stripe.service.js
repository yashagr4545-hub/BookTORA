import Stripe from 'stripe';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Thin wrapper around the Stripe SDK so that booking/payment services can be
 * tested with a mocked module and never handle secret keys directly.
 * Secrets stay on the server; only clientSecret values reach the frontend.
 */

let stripeClient = null;

export function isStripeConfigured() {
  return Boolean(env.STRIPE_SECRET_KEY);
}

export function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    throw new ApiError(503, 'Payments are not configured on this server');
  }
  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

/** Test helper: drop the cached client after env changes. */
export function resetStripeClient() {
  stripeClient = null;
}

export async function createPaymentIntent(params, options = {}) {
  return getStripe().paymentIntents.create(params, options);
}

export async function retrievePaymentIntent(paymentIntentId) {
  return getStripe().paymentIntents.retrieve(paymentIntentId);
}

export async function createRefund(params, options = {}) {
  return getStripe().refunds.create(params, options);
}

/** List refunds, for example all refunds for one PaymentIntent. */
export async function listRefunds(params) {
  return getStripe().refunds.list(params);
}

/**
 * Verify a Stripe webhook signature against the raw request body.
 * Throws ApiError(400) for missing configuration, missing signature or bad payload.
 */
export function constructWebhookEvent(rawBody, signature, secret = env.STRIPE_WEBHOOK_SECRET) {
  if (!rawBody || !signature) {
    throw new ApiError(400, 'Invalid webhook signature');
  }
  if (!secret) {
    throw new ApiError(400, 'Webhook signature verification is not configured');
  }
  try {
    return getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new ApiError(400, 'Invalid webhook signature');
  }
}
