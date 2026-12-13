const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** Money is stored as integer paise; this is the single place it becomes a display string. */
export const formatPrice = (paise: number) => (paise === 0 ? "Free" : inr.format(paise / 100));
