// Customer support contact channels.
// Edit these values to change where in-app support links point.

export const SUPPORT_EMAIL = "support@esnaked.com";

// WhatsApp number in international format, digits only (no +, no spaces).
// Example: "2348012345678" for +234 801 234 5678
export const SUPPORT_WHATSAPP = "2347077802207";

// Optional phone for tap-to-call. Set to "" to hide.
export const SUPPORT_PHONE = "+2347077802207";

export const supportEmailHref = (subject = "Esnaked support") =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;

export const supportWhatsAppHref = (message = "Hi Esnaked support, I need help with…") =>
  `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(message)}`;
