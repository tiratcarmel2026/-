/* Mailing system settings.
 * Leave SUPABASE_URL empty to run in local mode: everything is kept in this browser only,
 * and campaigns are exported as HTML instead of being sent.
 * To send for real, fill in the project URL and the publishable (anon) key — see mail/README.md. */
window.MAIL_CONFIG = {
  SUPABASE_URL: '',        // e.g. 'https://xxxx.supabase.co'
  SUPABASE_ANON_KEY: '',   // the publishable / anon key (safe to publish; the database rules protect the data)

  // Public address of the site, used for links inside emails (logo, unsubscribe page).
  // Empty = worked out from the current page address.
  SITE_URL: '',

  ORG_NAME: 'עיריית טירת כרמל',
  SLOGAN: 'סביבה טובה בין כרמל לים',
  CONTACT_LINE: 'מוקד עירוני 106',
  WEBSITE: 'https://www.tirat-carmel.muni.il',

  TOPICS: [
    { id: 'news',      label: 'חדשות ועדכוני העירייה' },
    { id: 'events',    label: 'אירועים, תרבות ופנאי' },
    { id: 'education', label: 'חינוך ונוער' },
    { id: 'emergency', label: 'חירום וביטחון' },
    { id: 'environment', label: 'איכות סביבה ותשתיות' },
    { id: 'business',  label: 'עסקים ותעסוקה' },
    { id: 'seniors',   label: 'גיל הזהב' }
  ],

  NEIGHBOURHOODS: [
    'מרכז העיר', 'שז"ר', 'דקר', 'עמידר', 'כהן', 'ביאליק', 'רמב"ם', 'גיורא', 'בן צבי',
    'נווה גלים', 'גלי כרמל', 'הכלניות', 'נוף ים', 'נאות כרמל', 'מעלה נוף', 'רמת בגין',
    'נווה אליאס', 'החותרים', 'איילת הכרמל'
  ]
};

/* Base address of the mail/ folder, ending with "/". */
window.MAIL_CONFIG.base = function () {
  var c = window.MAIL_CONFIG;
  if (c.SITE_URL) return c.SITE_URL.replace(/\/?$/, '/') + 'mail/';
  var p = location.pathname.replace(/[^/]*$/, '');
  return location.origin + p;
};
