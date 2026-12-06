export type BuiltInPageSlug = 'home' | 'about' | 'pay' | 'contact' | 'login' | 'tutorials' | 'register';

export type FontChoice =
  | 'Plus Jakarta Sans'
  | 'Outfit'
  | 'Manrope'
  | 'DM Sans'
  | 'Bricolage Grotesque'
  | 'Public Sans'
  | 'Playfair Display';

export interface ThemeConfig {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  buttonColor: string;
  buttonTextColor: string;
  fontFamily: FontChoice;
}

export interface ContentConfig {
  siteName: string;
  logoUrl: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaText: string;
  heroImageUrl: string;
  formTitle: string;
  formSubtitle: string;
  paymentMethodsNote: string;
  bannerTitle: string;
  bannerDescription: string;
  bannerImageUrl: string;
  aboutHeading: string;
  aboutLead: string;
  aboutBody: string;
  aboutImageUrl: string;
  contactHeading: string;
  contactDescription: string;
  contactPhone: string;
  contactEmail: string;
  contactAddress: string;
  contactHours: string;
  tutorialsHeading: string;
  tutorialsSubtitle: string;
  footerText: string;
}

export interface MenuItem {
  id: string;
  label: string;
  slug: string;
  type: 'builtin' | 'custom' | 'external';
  customUrl?: string;
  pageTitle?: string;
  pageBody?: string;
  showToCustomer?: boolean;
  adminOnly?: boolean;
  showInHeader: boolean;
  showInFooter: boolean;
  sortOrder: number;
}

export interface PublicSiteConfig {
  theme: ThemeConfig;
  content: ContentConfig;
  menu: MenuItem[];
  activationFeeGhs: number;
  paystackPublicKey: string;
  paystackConfigured: boolean;
  createAccountLink: string;
}

export interface AdminSettingsView {
  activationFeeGhs: number;
  createAccountLink: string;
  paystackPublicKey: string;
  hasPaystackSecretKey: boolean;
  paystackSecretKeyMasked: string;
}

export interface CustomerPublicRecord {
  id: number;
  fullName: string;
  storeName: string;
  email: string;
  phone: string;
  recommendedBy: string;
  amountPaid: number;
  paymentReference: string;
  paymentChannel: string;
  paymentStatus: 'paid' | 'pending';
  paidAt: string | null;
  createdAt: string;
  hasAccount?: boolean;
}

export interface AdminCustomerSummary {
  totalPaidCustomers: number;
  totalAmountCollected: number;
  pendingCustomers: number;
  customers: CustomerPublicRecord[];
}

export interface TrendPoint {
  periodKey: string;
  label: string;
  amountCollected: number;
  paidCount: number;
}

export interface ChannelBreakdownItem {
  channel: string;
  amountCollected: number;
  paidCount: number;
}

export interface AdminTrendsResponse {
  granularity: 'daily' | 'monthly';
  range: number;
  periodTotalAmount: number;
  periodPaidCount: number;
  averagePayment: number;
  series: TrendPoint[];
  channels: ChannelBreakdownItem[];
}

export interface TutorialVideo {
  id: number;
  title: string;
  description: string;
  videoUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  sortOrder: number;
  isPublished: boolean;
  createdAt: string;
}

export interface BrevoConfigView {
  hasBrevoApiKey: boolean;
  brevoApiKeyMasked: string;
  senderEmail: string;
  senderName: string;
  replyTo: string;
  autoSendActivationEmail: boolean;
  autoSendWelcomeEmail: boolean;
}

export interface EmailTemplate {
  id: number;
  slug: string;
  name: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  category: 'transactional' | 'reminder' | 'announcement';
  isActive: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface EmailLogRecord {
  id: number;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  templateSlug: string;
  provider: string;
  messageId: string;
  status: 'sent' | 'failed';
  errorMessage: string;
  createdAt: string;
}

