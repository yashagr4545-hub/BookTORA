import { useMemo, useState, type FormEvent } from 'react';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Lock } from 'lucide-react';
import { formatCurrency } from '@/utils/format';

let stripeCache: { key: string; promise: Promise<Stripe | null> } | null = null;

function getStripePromise(publishableKey: string): Promise<Stripe | null> {
  if (!stripeCache || stripeCache.key !== publishableKey) {
    stripeCache = { key: publishableKey, promise: loadStripe(publishableKey) };
  }
  return stripeCache.promise;
}

interface PaymentFormProps {
  amount: number;
  currency: string;
  onSuccess: () => void;
  onError: (message: string) => void;
}

function PaymentForm({ amount, currency, onSuccess, onError }: PaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || submitting) return;

    setSubmitting(true);
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: 'if_required',
      });

      if (result.error) {
        onError(result.error.message ?? 'Your payment could not be completed. Please try again.');
        return;
      }

      // Stripe returned without an error. This is NOT proof of payment:
      // the parent must wait for the backend booking status to become CONFIRMED.
      onSuccess();
    } catch {
      onError('Your payment could not be completed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement />
      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-violet-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        {submitting ? 'Processing payment...' : `Pay ${formatCurrency(amount, currency)}`}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-slate-500">
        Card details are handled by Stripe and never reach BOOKTORA servers. Your booking is
        confirmed only after the payment is verified on our server.
      </p>
    </form>
  );
}

interface PaymentStepProps {
  clientSecret: string;
  publishableKey: string;
  amount: number;
  currency: string;
  onSuccess: () => void;
  onError: (message: string) => void;
}

/**
 * Stripe Elements payment step. The secret key never exists on the client;
 * only the publishable key and a PaymentIntent clientSecret are used here.
 */
export function PaymentStep({
  clientSecret,
  publishableKey,
  amount,
  currency,
  onSuccess,
  onError,
}: PaymentStepProps) {
  const stripePromise = useMemo(() => getStripePromise(publishableKey), [publishableKey]);

  if (!publishableKey) {
    return (
      <p
        role="alert"
        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
      >
        Payments are not configured on this build. Set VITE_STRIPE_PUBLISHABLE_KEY to a Stripe
        test publishable key and reload the page.
      </p>
    );
  }

  return (
    <Elements stripe={stripePromise} options={{ clientSecret }}>
      <PaymentForm
        amount={amount}
        currency={currency}
        onSuccess={onSuccess}
        onError={onError}
      />
    </Elements>
  );
}

export default PaymentStep;
