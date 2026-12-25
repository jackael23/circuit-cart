import 'server-only';
import Stripe from 'stripe';
import { stripeSecretKey } from './env';

let stripe: Stripe | undefined;

/** One Stripe client per server instance. Test mode only (see env.ts). */
export function getStripe(): Stripe {
  stripe ??= new Stripe(stripeSecretKey(), {
    appInfo: { name: 'Circuit Cart (demo)' },
    maxNetworkRetries: 2,
  });
  return stripe;
}
