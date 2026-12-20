import { mountInvoiceCard } from './app/invoiceCard.js';
import { createInvoiceApp } from './app/invoiceApp.js';

/* ?v=239 — نقطهٔ سوار کردن برنامه.
   فاز ۱: یک نمونه روی document (رفتار یکسان با ?v=238).
   فاز ۲: این‌جا چند نمونه با ریشه‌های مختلف ساخته می‌شود و iframeها حذف می‌شوند. */
/* ?v=247 — مارک‌آپ کارت پیش‌فاکتور از قالب تزریق می‌شود (پیش‌نیاز چند کارت در فاز ۲) */
mountInvoiceCard(document);
const app = createInvoiceApp();
window.camacApp = app;
