/* Ready-made starting points for a new campaign. */
window.MailStarters = [
  {
    id: 'newsletter', name: 'ניוזלטר עירוני', desc: 'עדכון תקופתי: כמה נושאים, אירוע וקישור לאתר',
    campaign: {
      subject: 'מה חדש בטירת כרמל החודש',
      preheader: 'פרויקטים בעיר, אירועים קרובים ועדכונים חשובים',
      kicker: 'הניוזלטר העירוני',
      audience: { topics: [], neighbourhoods: [] },
      blocks: [
        { type: 'heading', size: 'l', text: 'העיר מתחדשת, ואתם בתמונה' },
        { type: 'text', text: 'ריכזנו עבורכם את העדכונים החשובים של החודש: מה נבנה, מה נפתח ומה מחכה לנו בהמשך.\n\nנשמח לשמוע מכם. אפשר להשיב למייל הזה או לפנות למוקד העירוני 106.' },
        { type: 'divider' },
        { type: 'heading', size: 'm', text: 'עבודות תשתית ברחוב הרצל' },
        { type: 'text', text: 'העבודות לחידוש המדרכות והתאורה נמשכות עד סוף החודש. **התנועה תוסט** לרחובות הסמוכים בשעות הבוקר.' },
        { type: 'event', title: 'ערב קהילתי בפארק העירוני', date: 'יום חמישי, 17 בדצמבר', time: '18:00', place: 'הפארק העירוני, רחוב הרצל', cost: 'הכניסה חופשית', text: 'מוזיקה, דוכנים ופעילות לכל המשפחה.', href: 'https://www.tirat-carmel.muni.il', cta: 'לפרטים נוספים' },
        { type: 'button', text: 'לכל העדכונים באתר העירייה', href: 'https://www.tirat-carmel.muni.il', color: 'navy' }
      ]
    }
  },
  {
    id: 'urgent', name: 'הודעה דחופה', desc: 'הודעה אחת, קצרה וברורה (הפסקת מים, סגירת כביש, חירום)',
    campaign: {
      subject: 'הודעה חשובה לתושבים: הפסקת מים מתוכננת',
      preheader: 'מחר בין 08:00 ל-14:00 בשכונות נוף ים ונאות כרמל',
      kicker: 'הודעה דחופה',
      audience: { topics: [], neighbourhoods: [] },
      blocks: [
        { type: 'notice', tone: 'urgent', title: 'הפסקת מים מחר, 08:00–14:00', text: 'בעקבות עבודות תחזוקה בקו המים הראשי תהיה הפסקת מים בשכונות **נוף ים** ו**נאות כרמל**.' },
        { type: 'text', text: 'מומלץ להצטייד במים לשתייה מראש. עם חידוש האספקה ייתכנו מים עכורים לזמן קצר. יש להזרים את המים מהברז כדקה.\n\nלשאלות ולדיווח על תקלה: מוקד עירוני 106, פתוח 24 שעות.' }
      ]
    }
  },
  {
    id: 'event', name: 'הזמנה לאירוע', desc: 'אירוע אחד: תמונה, פרטים וכפתור הרשמה',
    campaign: {
      subject: 'אתם מוזמנים: פסטיבל החורף של טירת כרמל',
      preheader: 'מופעים, סדנאות ואוכל טוב. הכניסה חופשית',
      kicker: 'אירועים בעיר',
      audience: { topics: ['events'], neighbourhoods: [] },
      blocks: [
        { type: 'heading', size: 'l', text: 'פסטיבל החורף חוזר לעיר!' },
        { type: 'text', text: 'שלושה ימים של מופעים, סדנאות לילדים ודוכני אוכל. מחכים לראות את כולכם.' },
        { type: 'event', title: 'פסטיבל החורף', date: '24–26 בדצמבר', time: '17:00–22:00', place: 'כיכר העירייה, רחוב הרצל', cost: 'הכניסה חופשית', href: 'https://www.tirat-carmel.muni.il', cta: 'לתוכנית המלאה ולהרשמה' }
      ]
    }
  },
  {
    id: 'blank', name: 'דף ריק', desc: 'מתחילים מאפס',
    campaign: { subject: '', preheader: '', kicker: 'דיוור עירוני', audience: { topics: [], neighbourhoods: [] }, blocks: [{ type: 'text', text: '' }] }
  }
];
