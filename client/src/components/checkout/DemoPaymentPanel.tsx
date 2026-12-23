import { useMemo, useState, type FormEvent } from 'react';
import { Building2, CreditCard, Smartphone, Wallet, Lock, ShieldCheck } from 'lucide-react';
import type { DemoPaymentMethod, DemoPaymentPayload } from '@/services/payment.service';
import { formatCurrency } from '@/utils/format';

const METHODS: { id: DemoPaymentMethod; label: string; description: string; icon: typeof CreditCard }[] = [
  { id: 'UPI', label: 'UPI', description: 'Pay with a UPI ID', icon: Smartphone },
  { id: 'CREDIT_CARD', label: 'Credit Card', description: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { id: 'DEBIT_CARD', label: 'Debit Card', description: 'All bank debit cards', icon: Wallet },
  { id: 'NET_BANKING', label: 'Net Banking', description: 'Choose your bank', icon: Building2 },
];

const BANKS = ['BOOKTORA Demo Bank', 'HDFC Demo Bank', 'ICICI Demo Bank', 'SBI Demo Bank', 'Axis Demo Bank'];

interface Props {
  amount: number;
  currency: string;
  onSubmit: (payload: DemoPaymentPayload) => void;
  disabled?: boolean;
}

export function DemoPaymentPanel({ amount, currency, onSubmit, disabled }: Props) {
  const [method, setMethod] = useState<DemoPaymentMethod>('UPI');
  const [upiId, setUpiId] = useState('demo@booktora');
  const [cardholder, setCardholder] = useState('Demo Customer');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('12/30');
  const [cvv, setCvv] = useState('123');
  const [bank, setBank] = useState(BANKS[0]);
  const [localError, setLocalError] = useState<string | null>(null);

  const totalText = useMemo(() => formatCurrency(amount, currency), [amount, currency]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    if (method === 'UPI') {
      if (!/^[A-Za-z0-9._-]{2,40}@[A-Za-z0-9.-]{2,30}$/.test(upiId.trim())) {
        setLocalError('Enter a UPI ID like demo@booktora.');
        return;
      }
      onSubmit({ method, upiId: upiId.trim() });
      return;
    }

    if (method === 'NET_BANKING') {
      onSubmit({ method, bank });
      return;
    }

    if (!cardholder.trim() || cardNumber.replace(/\s/g, '').length < 12 || !/^\d{2}\/\d{2}$/.test(expiry) || cvv.length < 3) {
      setLocalError('Check the card details. This is demo data only.');
      return;
    }
    onSubmit({ method });
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">
              Demo Payment
            </p>
            <p className="mt-1 text-sm text-slate-700">
              No real money is charged. This is a simulated payment for testing.
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
              Total payable
            </p>
            <p className="text-2xl font-extrabold text-navy-950 tabular-nums">{totalText}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {METHODS.map((item) => {
          const Icon = item.icon;
          const selected = method === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMethod(item.id)}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                selected
                  ? 'border-violet-400 bg-violet-50/60 ring-2 ring-violet-200'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-bold text-navy-950">{item.label}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{item.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {method === 'UPI' && (
          <div>
            <label className="text-sm font-semibold text-navy-950" htmlFor="demo-upi">
              UPI ID
            </label>
            <input
              id="demo-upi"
              type="text"
              value={upiId}
              onChange={(event) => setUpiId(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
            />
            <p className="mt-1 text-xs text-slate-500">
              Demo payment only. No real UPI transaction is created.
            </p>
          </div>
        )}

        {(method === 'CREDIT_CARD' || method === 'DEBIT_CARD') && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-bold tracking-wide text-amber-700 uppercase">
              Test-only sample data. Do not enter real card details.
            </p>
            <div>
              <label className="text-sm font-semibold text-navy-950" htmlFor="demo-cardholder">
                Cardholder name
              </label>
              <input
                id="demo-cardholder"
                type="text"
                value={cardholder}
                onChange={(event) => setCardholder(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-navy-950" htmlFor="demo-card-number">
                Card number
              </label>
              <input
                id="demo-card-number"
                type="text"
                value={cardNumber}
                onChange={(event) => setCardNumber(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-semibold text-navy-950" htmlFor="demo-expiry">
                  Expiry
                </label>
                <input
                  id="demo-expiry"
                  type="text"
                  value={expiry}
                  onChange={(event) => setExpiry(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-navy-950" htmlFor="demo-cvv">
                  CVV
                </label>
                <input
                  id="demo-cvv"
                  type="password"
                  value={cvv}
                  onChange={(event) => setCvv(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
                />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Card details stay in this browser. They are never sent to or stored by BOOKTORA.
            </p>
          </div>
        )}

        {method === 'NET_BANKING' && (
          <div>
            <label className="text-sm font-semibold text-navy-950" htmlFor="demo-bank">
              Select a bank
            </label>
            <select
              id="demo-bank"
              value={bank}
              onChange={(event) => setBank(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
            >
              {BANKS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              You will see a simulated bank confirmation screen. No real banking service is used.
            </p>
          </div>
        )}

        {localError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {localError}
          </p>
        )}

        <button
          type="submit"
          disabled={disabled}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-violet-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Lock className="h-4 w-4" aria-hidden="true" />
          Pay {totalText}
        </button>

        <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          Demo payment. Your booking is confirmed only after the server verifies it.
        </p>
      </form>
    </div>
  );
}

export default DemoPaymentPanel;
