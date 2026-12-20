import { createInvoiceApp } from './app/invoiceApp.js';

/* ?v=239 — نقطهٔ سوار کردن برنامه.
   فاز ۱: یک نمونه روی document (رفتار یکسان با ?v=238).
   فاز ۲: این‌جا چند نمونه با ریشه‌های مختلف ساخته می‌شود و iframeها حذف می‌شوند. */
const app = createInvoiceApp();
window.camacApp = app;
