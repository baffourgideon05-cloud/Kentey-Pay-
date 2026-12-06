import type { ContentConfig, MenuItem, ThemeConfig } from '../types.ts';

export const DEFAULT_THEME: ThemeConfig = {
  primaryColor: '#0F5132',
  secondaryColor: '#D97706',
  backgroundColor: '#FAF9F6',
  surfaceColor: '#FFFFFF',
  textColor: '#14171A',
  mutedTextColor: '#52606D',
  buttonColor: '#0F5132',
  buttonTextColor: '#FFFFFF',
  fontFamily: 'Plus Jakarta Sans',
};

export const DEFAULT_CONTENT: ContentConfig = {
  siteName: 'KentePay Activation',
  logoUrl: '',
  heroKicker: 'Merchant Activation Portal · Ghana',
  heroTitle: 'Activate your online store in minutes.',
  heroSubtitle:
    'Complete your merchant registration and pay the one-time activation fee securely via MTN MoMo, Telecel Cash, AirtelTigo Money, card, or bank transfer. Once confirmed, you will be redirected straight to create your store account.',
  heroCtaText: 'Pay Activation Fee',
  heroImageUrl: '/src/assets/images/hero_ghana_merchant_1795264108461.jpg',
  formTitle: 'Merchant Registration & Payment',
  formSubtitle:
    'Enter your store details to pay the activation fee securely via Paystack. Create a Client Area account anytime to revisit your receipt and tutorial videos.',
  paymentMethodsNote: 'MTN MoMo · Telecel Cash · AirtelTigo Money · Bank Card · Bank Transfer',
  bannerTitle: 'Built for Ghanaian shop owners and growing brands',
  bannerDescription:
    'Pay seamlessly from your phone in Ghana Cedis (GHS). Every payment is verified directly with Paystack before unlocking your store account creation link.',
  bannerImageUrl: '/src/assets/images/banner_mobile_payment_1795264107834.jpg',
  aboutHeading: 'Why merchant activation is quick and transparent',
  aboutLead:
    'This dedicated portal handles activation fee collection and verified payment record-keeping before you launch your storefront.',
  aboutBody:
    'Once your one-time activation fee is verified, your store details are permanently recorded and you are automatically guided to set up your main store account. Create your Client Area account before or after payment to download your receipt, watch tutorial videos, or reopen your store creation link anytime.',
  aboutImageUrl: '/src/assets/images/about_merchant_setup_1795264108836.jpg',
  contactHeading: 'Need help with your activation payment?',
  contactDescription:
    'Reach our Ghana merchant support desk if you completed a Mobile Money transfer and need assistance checking your verification status.',
  contactPhone: '+233 24 000 0000',
  contactEmail: 'support@kentepay-activation.example',
  contactAddress: 'Osu Oxford Street, Accra, Ghana',
  contactHours: 'Monday – Saturday, 8:00 AM – 6:00 PM GMT',
  tutorialsHeading: 'How to Use Your Store After Payment',
  tutorialsSubtitle:
    'Watch these step-by-step video guides or download them to your phone to learn how to set up and manage your store after completing your activation fee.',
  footerText: 'Verified merchant activation records powered by Paystack Ghana.',
};

export const DEFAULT_MENU: MenuItem[] = [
  {
    id: 'menu-home',
    label: 'Home',
    slug: 'home',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 0,
  },
  {
    id: 'menu-about',
    label: 'About',
    slug: 'about',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 1,
  },
  {
    id: 'menu-pay',
    label: 'Pay Now',
    slug: 'pay',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 2,
  },
  {
    id: 'menu-tutorials',
    label: 'Tutorials',
    slug: 'tutorials',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 3,
  },
  {
    id: 'menu-contact',
    label: 'Contact',
    slug: 'contact',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 4,
  },
  {
    id: 'menu-register',
    label: 'Create Account',
    slug: 'register',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 5,
  },
  {
    id: 'menu-login',
    label: 'Login',
    slug: 'login',
    type: 'builtin',
    showToCustomer: true,
    showInHeader: true,
    showInFooter: true,
    sortOrder: 6,
  },
];

export const DEFAULT_SETTINGS = {
  activationFeeGhs: 150,
  createAccountLink: 'https://example.com/create-store-account',
  paystackPublicKey: '',
  paystackSecretKey: '',
};
