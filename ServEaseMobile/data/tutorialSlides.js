// data/tutorialSlides.js  (asset paths assume files are in assets/tutorial/)
// aspect = width / height of the PNG, so every illustration scales to fit without distortion.
export const TUTORIAL_SLIDES = {
  customer: [
    { id: 'c1', icon: require('../assets/tutorial/icon_request_white.png'), iconSize: 30,
      image: require('../assets/tutorial/create.png'), aspect: 395 / 155,
      title: 'Create a service request',
      body: "This button opens up a form. Tell us what's broken. Pick a category, describe the problem, and attach photos so service providers know what to expect." },
    { id: 'c2', icon: require('../assets/tutorial/icon_document_white.png'), iconSize: 24,
      image: require('../assets/tutorial/quotation.png'), aspect: 320 / 155,
      title: 'Compare quotations',
      body: "Verified service providers send you quotes. Approve, negotiate, or decline — you're always in control." },
    { id: 'c3', icon: require('../assets/tutorial/icon_wrench.png'), iconSize: 30,
      image: require('../assets/tutorial/repair_tracking.png'), aspect: 282 / 154,
      title: 'Track your repair',
      body: 'Follow every step in real time, from the provider on the way to repair completed, and chat anytime.' },
    { id: 'c4', icon: null, stars: true, // 5 x icon_star.png row, no illustration
      title: 'Pay securely & review',
      body: 'Settle payments in the app, get a digital receipt, and rate your provider to help the community.' },
  ],
  provider: [
    { id: 'p1', icon: require('../assets/tutorial/icon_request_white.png'), iconSize: 30,
      image: require('../assets/tutorial/requests.png'), aspect: 747 / 242,
      title: 'Receive service requests',
      body: 'Customers nearby send you repair requests. Review the details and photos, then decide whether to take the job...' },
    { id: 'p2', icon: require('../assets/tutorial/icon_document_white.png'), iconSize: 24,
      image: require('../assets/tutorial/sendquotation.png'), aspect: 563 / 422,
      title: 'Send your quotation',
      body: 'Quote a fair price. Customers can approve, negotiate, or decline — and you can respond right in the app.' },
    { id: 'p3', icon: require('../assets/tutorial/icon_wrench.png'), iconSize: 30,
      image: require('../assets/tutorial/updates_status.png'), aspect: 288 / 147,
      title: 'Update job status',
      body: 'Keep customers informed by marking when you\'re preparing, on the way, arrived, and completed.' },
    { id: 'p4', icon: require('../assets/tutorial/icon_wallet.png'), iconSize: 28,
      image: require('../assets/tutorial/earnings.png'), aspect: 508 / 191,
      title: 'Track your earnings',
      body: "See what you've earned and what's still pending, all in one place." },
  ],
};