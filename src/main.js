import { mountAppShell } from './app/appShell.js';
import { createInvoiceApp } from './app/invoiceApp.js';

/* ?v=239 — نقطهٔ سوار کردن برنامه.
   فاز ۱: یک نمونه روی document (رفتار یکسان با ?v=238).
   فاز ۲: این‌جا چند نمونه با ریشه‌های مختلف ساخته می‌شود و iframeها حذف می‌شوند. */
/* ?v=248 — پوستهٔ چهار تب (با id) از قالب تزریق می‌شود؛ پیش‌نیاز چند نمونه در فاز ۲ */
mountAppShell(document);
const app = createInvoiceApp();
window.camacApp = app;
