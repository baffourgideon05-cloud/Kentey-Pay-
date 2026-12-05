declare module '@paystack/inline-js' {
  export interface PaystackTransactionCallback {
    reference?: string;
    status?: string;
    message?: string;
  }

  export interface PaystackResumeCallbacks {
    onSuccess?: (transaction: PaystackTransactionCallback) => void;
    onCancel?: () => void;
    onError?: (error: { message?: string }) => void;
  }

  export default class PaystackPop {
    resumeTransaction(accessCode: string, callbacks?: PaystackResumeCallbacks): void;
  }
}
