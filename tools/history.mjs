/*
 * The demo's weeks before its two working days (unit S35), for Prompt metrics: Spots between its
 * people over the eight weeks before, finished with receipts (the prompts given, the tokens spent),
 * some sent back and sent again, some passed on, some run with a prompt the receiver changed, so
 * that every column of the screen has numbers at "Last 30 days" and at "All time", and Ash and Bob
 * each see a full cloud of their own words at their own desk.
 *
 * Each person asks in their own manner, and their words repeat across their prompts, so that what
 * they say most passes the rule of three (packages/core/src/words.ts): Ash hedges (maybe, just,
 * I guess, for now, probably), Bob insists (please, make sure, must, always, never, exactly), Priya
 * is brief (only, keep, same, small, existing), Mo is casual (quick, try, something, stuff, if
 * possible).
 *
 * Made as the rest of the examples are, through the real routes in seed mode (x-spot-at): Ash and
 * Bob send and revise through their desks, and run what is sent to them on their desks with the
 * scripted agent and pretend figures; everyone else acts at the hub, as a person with another desk
 * would: they start a Spot with the prompt as they run it, and finish it with the agent's figures
 * and what they said to it, or by hand, send it back, or pass it on. Only Ash and Bob have desks,
 * so in this history they are sent back nothing and pass nothing on: their own lists (In's records)
 * keep what the two working days gave them.
 *
 * Unit S40: each Spot is made as the Create page makes one (`spotBody`, tools/seed-lib.mjs), with a
 * title, The Definition of Done, a prompt and the kind of artifact it needs (`needs`), and is
 * finished with that kind (`handed`): a link or a pull request's address, an email's line ("who |
 * subject"), or a file of that name its receiver uploads at the hub. What Ash and Bob run on their
 * desks asks for a link, which the scripted agent's marks give. Two are sent with Review before done
 * (`review`) and signed off by their senders.
 *
 * `past(days, hour, minute)` is that time `days` days before the demo's day, a Saturday moved to
 * its Friday and a Sunday to its Monday; the history runs from 58 days before to 4 days before.
 */

import { definitionOf, LABELS } from "./seed-lib.mjs";

const MINUTE = 60_000;
const after = (at, minutes) => new Date(Date.parse(at) + minutes * MINUTE).toISOString();

/**
 * The history, oldest first. `run`: the receiver's agent ran it, `work` minutes, with these tokens
 * in and out (null: it reported none), and what the receiver said to it as it worked (`said`) and
 * answered (`answered`); `changed`: the prompt the receiver ran instead of the one sent. `hand`:
 * done by hand, with this summary. `back`: first sent back with `reason`, then sent again with the
 * prompt `again`. `pass`: first passed on to this person, who finishes it. `done`: its Definition
 * of Done; `needs`: the kind of artifact it asks for, and `handed`: what was handed back for it (an
 * address, an email's line, a file's name); `review`: sent with Review before done (unit S40).
 */
export const HISTORY = [
  // ── eight weeks before ──
  {
    days: 58,
    at: [9, 40],
    from: "Ash",
    to: "Priya",
    title: "Clean up the expired coupon codes",
    done: "No coupon that ran out last year is left in billing; the table is as it was.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/billing/pull/388",
    prompt:
      "Maybe it is time to clean up the coupon codes in billing. Just the ones that ran out last year, I guess. Probably keep the table as it is for now.",
    run: { work: 18, tokens: [182_000, 9_400], said: ["Only last year's, yes."] },
  },
  {
    days: 57,
    at: [11, 5],
    from: "Bob",
    to: "Femi",
    title: "Test the checkout on every browser we support",
    done: "A list of every supported browser, each with the checkout tried with a saved card and a new one.",
    needs: "file",
    handed: "checkout-browsers.csv",
    prompt:
      "Please test the checkout on every browser we support. Make sure each step works with a saved card and a new card. Do not skip the old Safari; the checkout must work there too.",
    run: { work: 34, tokens: [96_000, 5_100], said: ["Please write down the exact versions."] },
  },
  {
    days: 55,
    at: [14, 20],
    from: "Mo",
    to: "Cleo",
    title: "Answer the backlog of delivery questions",
    done: "Every delivery question in the help inbox has an answer, or a note for Mo.",
    needs: "email",
    handed: "Mo <mo@shop.example.test> | Six delivery questions that need a refund",
    prompt:
      "Quick one: there's a pile of delivery questions in the help inbox. Try to answer the easy stuff, and maybe leave something for me if possible.",
    hand: "Answered 31 of them; 6 need a refund, left for Mo.",
  },
  {
    days: 54,
    at: [10, 15],
    from: "Ash",
    to: "Mo",
    title: "Look at the noisy disk alerts on billing",
    done: "The billing disk alerts fire only when a disk is nearly full.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/infra/pull/141",
    prompt:
      "The disk alerts on billing are kind of noisy. Maybe raise the limit a little, but I guess we still want to hear about a full disk. Nothing fancy for now.",
    run: { work: 12, tokens: [64_000, 3_300], changed: true },
  },
  {
    days: 52,
    at: [15, 0],
    from: "Priya",
    to: "Jun",
    title: "Redraw the refund status badge",
    done: "The refund badge has its new icon, in the same colours.",
    needs: "file",
    handed: "refund-badge.png",
    prompt: "Redraw the refund status badge. Keep the same colours. Only the icon. Small change.",
    hand: "Drawn; the badge keeps its colours, with a new arrow.",
  },
  {
    days: 50,
    at: [9, 30],
    from: "Bob",
    to: "Rosa",
    title: "Rewrite the password reset email",
    done: "The password reset email says how long the link works and asks for nothing secret.",
    needs: "link",
    handed: "https://shop-web.example.test/preview/emails/password-reset",
    prompt:
      "Please rewrite the password reset email. Make sure it says exactly how long the link works. Never ask for the password in it.",
    back: {
      reason: "How long does the link work now? The docs say 1 hour, the code says 24.",
      again:
        "Please rewrite the password reset email. The link works for exactly 1 hour, so make sure it says that. Never ask for the password in it. The email must read well on a phone.",
    },
    run: { work: 9, tokens: [41_000, 2_900] },
  },
  {
    days: 49,
    at: [13, 45],
    from: "Ash",
    to: "Bob",
    desk: true,
    title: "Make the product cards a bit lighter",
    done: "The product cards have a thinner border and more space, in both looks.",
    needs: "link",
    handed: "https://shop-web.example.test/preview/product-cards",
    prompt:
      "The product cards feel kind of heavy. Maybe a thinner border and a bit more space? Just a small change for now, I guess, but also check the dark look.",
    run: { work: 22, tokens: [138_000, 8_200] },
  },
  {
    days: 47,
    at: [10, 50],
    from: "Mo",
    to: "Priya",
    title: "Count the failed payments last month",
    done: "Mo has last month's failed payments, by card type.",
    needs: "file",
    handed: "failed-payments-by-card.csv",
    prompt:
      "Quick count of the failed payments last month, if possible. Something rough is fine, maybe by card type. I'll try to read it later.",
    run: { work: 7, tokens: [52_000, 2_100] },
  },
  {
    days: 45,
    at: [16, 10],
    from: "Bob",
    to: "Ash",
    desk: true,
    title: "Add a test for every route of the cart API",
    done: "Every route of the cart API has a test of its answers and its errors, and the suite passes.",
    needs: "link",
    handed: "https://git.example.test/shop/feed-service/compare/cart-api-tests",
    prompt:
      "Please add a test for every route of the cart API. Make sure each one checks the error answers as well. Do not skip any. Always run the whole suite again before you finish.",
    run: { work: 41, tokens: [264_000, 14_800] },
  },
  {
    days: 44,
    at: [9, 20],
    from: "Ash",
    to: "Femi",
    title: "Try the new invoice layout on a few accounts",
    done: "The new invoice layout was tried on a few small accounts, with a note of what looks off.",
    needs: "file",
    handed: "invoice-layout-notes.md",
    prompt:
      "Maybe try the new invoice layout on a few accounts first? Just the small ones, I guess. Also note anything that looks off, but no need to fix it for now.",
    run: {
      work: 26,
      tokens: [88_000, 4_700],
      said: ["Also try one with a refund on it."],
      answered: ["The three smallest, yes."],
    },
  },
  {
    days: 43,
    at: [11, 30],
    from: "Priya",
    to: "Mo",
    title: "Rotate the payment webhook secret",
    done: "The payment webhook uses the new secret; the old one stops working after a day.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/billing/pull/395",
    prompt: "Rotate the payment webhook secret. Keep the old one a day. Nothing else.",
    run: { work: 6, tokens: null },
  },
  {
    days: 41,
    at: [14, 0],
    from: "Bob",
    to: "Jun",
    title: "Draw every state of the checkout button",
    done: "A picture of the checkout button ready, busy, done and failed, all the same size.",
    needs: "file",
    handed: "checkout-button-states.png",
    prompt:
      "Please draw every state of the checkout button: ready, busy, done and failed. Make sure they all have exactly the same size. Never rely on colour alone.",
    pass: "Rosa",
    run: { work: 15, tokens: [33_000, 2_400], changed: true },
  },
  // ── six weeks before ──
  {
    days: 39,
    at: [10, 25],
    from: "Ash",
    to: "Cleo",
    title: "Write a short answer for the VAT question",
    done: "The help pages say in a few lines why the VAT changed and who to ask.",
    needs: "link",
    handed: "https://shop-web.example.test/help/payments/vat-change",
    prompt:
      "People keep asking why the VAT changed. Maybe write a short answer for the help pages? Just the gist, I guess, but probably also say who to ask.",
    hand: "Written; it is under Payments in the help pages.",
  },
  {
    days: 38,
    at: [15, 40],
    from: "Mo",
    to: "Femi",
    title: "Check the staging logins",
    done: "Each test account logs in on staging, or there is a note of why not.",
    needs: "email",
    handed: "Mo <mo@shop.example.test> | Staging logins: two test accounts locked",
    prompt:
      "Can you try the staging logins quick? Something is kind of off with the old accounts. Maybe it's just stuff from the move.",
    back: {
      reason: "Which old accounts? Staging has none from before the move.",
      again:
        "Can you try the staging logins with the test accounts from the list? Something is kind of off, maybe just stuff from the move. Quick look is fine.",
    },
    run: { work: 11, tokens: [47_000, 2_600] },
  },
  {
    days: 36,
    at: [9, 10],
    from: "Bob",
    to: "Priya",
    title: "Reconcile the refunds with the bank",
    done: "Last week's refunds match the bank statement line by line.",
    needs: "file",
    handed: "refunds-against-bank.csv",
    review: true,
    prompt:
      "Please reconcile every refund last week with the bank statement. Make sure the totals match exactly; never round a line. This must be done before Friday.",
    run: {
      work: 38,
      tokens: [312_000, 12_900],
      said: ["Please include the two refunds from Sunday as well."],
    },
  },
  {
    days: 35,
    at: [13, 15],
    from: "Ash",
    to: "Jun",
    title: "Sketch a simpler order page",
    done: "A sketch of the order page with only its main parts.",
    needs: "file",
    handed: "order-page-sketch.png",
    prompt:
      "The order page feels kind of busy. Maybe sketch something simpler? Just the main parts, I guess. Also, the totals could probably move up, but I'm not sure.",
    run: { work: 20, tokens: [72_000, 5_600], changed: true },
  },
  {
    days: 33,
    at: [10, 0],
    from: "Priya",
    to: "Ash",
    desk: true,
    title: "Add the currency to the payout export",
    done: "The payout export has a currency column, and its rows keep their order.",
    needs: "link",
    handed: "https://git.example.test/shop/billing/compare/payout-currency",
    prompt: "Add the currency to the payout export. Same file, one new column. Keep the order.",
    run: { work: 14, tokens: [92_000, 5_200] },
  },
  {
    days: 32,
    at: [15, 30],
    from: "Bob",
    to: "Mo",
    title: "Back up the shop database before the move",
    done: "Two tested copies of the shop database are kept, and the old one is still there.",
    needs: "email",
    handed: "Bob <bob@shop.example.test> | Shop database: two tested copies kept",
    prompt:
      "Please back up the shop database before the move. Make sure the backup is tested, restore it once. Always keep two copies. Do not delete the old one.",
    run: { work: 29, tokens: [58_000, 3_100], answered: ["Yes, both copies off site."] },
  },
  // ── the last four weeks ──
  {
    days: 29,
    at: [9, 45],
    from: "Ash",
    to: "Priya",
    title: "Look at the payout rounding",
    done: "The payout in question is checked, and fixed if it was a cent off.",
    needs: "email",
    handed: "Ash <ash@shop.example.test> | Hartley & Co, payout of the 3rd: the rounding was right",
    prompt:
      "Maybe look at the payout rounding? It's probably fine, but a seller says it's a cent off. Just check one payout first, I guess.",
    back: {
      reason: "Which seller, and which payout?",
      again:
        "Maybe look at the payout rounding for the seller Hartley & Co, the payout of the 3rd? It's probably fine, but just check that one first, I guess.",
    },
    run: { work: 16, tokens: [124_000, 6_800], said: ["Only that payout, then stop."] },
  },
  {
    days: 28,
    at: [11, 20],
    from: "Mo",
    to: "Rosa",
    title: "Tidy the shipping page words",
    done: "The shipping page reads friendlier and is no longer than before.",
    needs: "github:pr-open",
    handed: "https://git.example.test/shop/shop-web/pull/455",
    prompt:
      "Quick pass on the shipping page words if possible? Something friendlier, kind of. Try not to make it longer.",
    run: { work: 8, tokens: [29_000, 2_200] },
  },
  {
    days: 27,
    at: [14, 30],
    from: "Bob",
    to: "Cleo",
    title: "Answer every review older than a week",
    done: "Every shop review older than a week has an answer, by the guide.",
    needs: "link",
    handed: "https://shop-web.example.test/admin/reviews?answered=this-week",
    prompt:
      "Please answer every shop review older than a week. Make sure each answer uses the customer's name. Never promise a refund. All of them, exactly as the guide says.",
    pass: "Rosa",
    hand: "All 22 answered, by the guide.",
  },
  {
    days: 26,
    at: [10, 10],
    from: "Ash",
    to: "Mo",
    title: "Move the night jobs an hour later",
    done: "The billing night jobs start an hour later, and the reports still go out.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/infra/pull/162",
    prompt:
      "Maybe move the night jobs an hour later? They kind of clash with the backups. Just the billing ones for now, but also check the reports still go out.",
    run: { work: 10, tokens: [43_000, 2_300] },
  },
  {
    days: 25,
    at: [15, 5],
    from: "Priya",
    to: "Femi",
    title: "Test the payout export",
    done: "The payout export's new column was tried on the usual accounts.",
    needs: "file",
    handed: "payout-export-check.csv",
    prompt: "Test the payout export. Only the new column. Same accounts as last time.",
    run: { work: 12, tokens: [38_000, 1_900], changed: true },
  },
  {
    days: 24,
    at: [9, 35],
    from: "Bob",
    to: "Ash",
    desk: true,
    title: "Add the order number to every email",
    done: "The four order emails carry the order number, in their subject too.",
    needs: "link",
    handed: "https://shop-web.example.test/preview/emails/order-confirmed",
    prompt:
      "Please add the order number to every email the shop sends. Make sure it is exactly the same format everywhere, and never leave it out of the subject.",
    changed:
      "Please add the order number to every email the shop sends, in the same format everywhere and in the subject. Start with the four order emails; the others come next week.",
    run: { work: 27, tokens: [176_000, 9_900] },
  },
  {
    days: 23,
    at: [13, 0],
    from: "Ash",
    to: "Rosa",
    title: "Soften the out of stock message",
    done: "The out of stock message is kinder, and says when the item comes back if known.",
    needs: "link",
    handed: "https://shop-web.example.test/preview/out-of-stock",
    prompt:
      "The out of stock message is kind of blunt. Maybe soften it a bit? Just a line, I guess, and probably say when it comes back, if we know.",
    run: { work: 6, tokens: [24_000, 1_700] },
  },
  {
    days: 22,
    at: [10, 40],
    from: "Bob",
    to: "Femi",
    title: "Run the full test suite on the release branch",
    done: "The full suite passes on the release branch, nothing skipped.",
    needs: "link",
    handed: "https://git.example.test/shop/shop-web/actions/runs/9182",
    prompt:
      "Please run the full test suite on the release branch again. Make sure every test passes, all of them, and do not mark flaky ones as skipped. The branch must be green before the release.",
    run: {
      work: 44,
      tokens: [205_000, 7_400],
      said: ["Please run the payment tests twice."],
      answered: ["No, never skip them."],
    },
  },
  {
    days: 21,
    at: [14, 50],
    from: "Mo",
    to: "Jun",
    title: "Make the status page look less scary",
    done: "A calmer sketch of the status page for when something is down.",
    needs: "file",
    handed: "status-page-calmer.png",
    prompt:
      "The status page looks kind of scary when something's down. Try something calmer if possible, maybe softer colours. Quick sketch is fine.",
    run: { work: 18, tokens: [61_000, 4_200] },
  },
  {
    days: 20,
    at: [9, 15],
    from: "Ash",
    to: "Femi",
    title: "Check the gift card balance after a refund",
    done: "A note of what a gift card's balance does after a refund, on one or two cards.",
    needs: "email",
    handed: "Ash <ash@shop.example.test> | Gift card balance after a refund: it goes back up",
    prompt:
      "Maybe check the gift card balance after a refund? I guess it should go back up, but I'm not sure it does. Just one or two cards for now.",
    back: {
      reason: "Refunds to gift cards are off on staging; can I use the test shop?",
      again:
        "Maybe check the gift card balance after a refund, on the test shop? I guess it should go back up, but I'm not sure it does. Just one or two cards for now.",
    },
    run: { work: 13, tokens: [57_000, 3_000] },
  },
  {
    days: 19,
    at: [11, 0],
    from: "Priya",
    to: "Cleo",
    title: "Reply to the bank about the chargeback",
    done: "The bank has our reply to the chargeback, with the facts.",
    needs: "email",
    handed: "Chargebacks <chargebacks@bank.example.test> | Chargeback 22-0917: our reply",
    prompt: "Reply to the bank about the chargeback. Keep it short. Only the facts.",
    hand: "Replied with the order, the delivery and the customer's emails.",
  },
  {
    days: 18,
    at: [15, 20],
    from: "Bob",
    to: "Jun",
    title: "Draw the error page for the shop",
    done: "A picture of the shop's error page in both looks, with a way back to the shop.",
    needs: "file",
    handed: "shop-error-page.png",
    prompt:
      "Please draw the shop's error page. Make sure it always has a way back to the shop and never shows the error code alone. Exactly one picture, both looks.",
    run: { work: 21, tokens: [84_000, 6_100] },
  },
  {
    days: 17,
    at: [10, 30],
    from: "Ash",
    to: "Bob",
    desk: true,
    title: "Show the delivery date on the order page",
    done: "The order page shows the estimated delivery date, and a line when it changes.",
    needs: "link",
    handed: "https://shop-web.example.test/preview/order-delivery-date",
    prompt:
      "Maybe show the delivery date on the order page? Just the estimate for now, I guess, but also a line when it changes. Probably under the address.",
    run: { work: 31, tokens: [158_000, 10_400] },
  },
  {
    days: 16,
    at: [13, 40],
    from: "Mo",
    to: "Priya",
    title: "Pull the refund numbers for the review",
    done: "Mo has the refund numbers by week for Friday's review.",
    needs: "file",
    handed: "refunds-by-week.csv",
    prompt:
      "Quick favour: pull the refund numbers for Friday's review if possible? Something rough, maybe by week. Try not to spend long on it.",
    run: { work: 9, tokens: [45_000, 2_000] },
  },
  {
    days: 15,
    at: [9, 50],
    from: "Bob",
    to: "Mo",
    title: "Renew the shop's domain",
    done: "The shop's domain is renewed, with auto-renew on.",
    needs: "email",
    handed: "Bob <bob@shop.example.test> | The shop's domain is renewed for two years",
    prompt:
      "Please renew the shop's domain before it runs out. Make sure auto-renew is on. Always use the company card. Do not change anything else.",
    hand: "Renewed for two years; auto-renew is on.",
  },
  {
    days: 14,
    at: [14, 15],
    from: "Ash",
    to: "Cleo",
    title: "Gather what people say about the new checkout",
    done: "A short list of what people said about the new checkout in the last two weeks.",
    needs: "file",
    handed: "checkout-feedback.md",
    prompt:
      "Maybe gather what people say about the new checkout? Just the last two weeks, I guess. Also the good stuff, not only complaints, but keep it short for now.",
    run: { work: 15, tokens: [71_000, 4_400], changed: true },
  },
  {
    days: 13,
    at: [11, 10],
    from: "Bob",
    to: "Rosa",
    title: "Check every product title for typos",
    done: "The new import's product titles have no typos, and every brand is written as its maker writes it.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/feed-service/pull/471",
    prompt:
      "Please check every product title for typos. Make sure the brand names are exactly as the makers write them, and never change a price. All of them, again, after the import.",
    back: {
      reason: "Every one of the 4,000? Or the new import alone?",
      again:
        "Please check every product title from the new import for typos. Make sure the brand names are exactly as the makers write them. Never change a price.",
    },
    run: { work: 37, tokens: [143_000, 8_800] },
  },
  {
    days: 12,
    at: [15, 45],
    from: "Priya",
    to: "Mo",
    title: "Lower the log level on billing",
    done: "Billing's payment logs are at the lower level, in the same format.",
    needs: "github:pr-merged",
    handed: "https://git.example.test/shop/billing/pull/433",
    prompt: "Lower the log level on billing. Only for payments. Keep the same format.",
    run: { work: 5, tokens: [21_000, 1_100] },
  },
  {
    days: 11,
    at: [10, 5],
    from: "Ash",
    to: "Jun",
    title: "Try a softer colour for the sale banner",
    done: "Two or three softer colours tried on the sale banner, the dark look unchanged.",
    needs: "file",
    handed: "sale-banner-colours.png",
    prompt:
      "The sale banner is kind of loud. Maybe try a softer colour? Just two or three, I guess, and probably keep the dark look as it is for now.",
    pass: "Rosa",
    run: { work: 10, tokens: [36_000, 2_700] },
  },
  {
    days: 10,
    at: [13, 20],
    from: "Bob",
    to: "Ash",
    desk: true,
    title: "Log every failed payment with its reason",
    done: "Every failed payment is logged with its reason, for all three providers, and no card number is in the log.",
    needs: "link",
    handed: "https://git.example.test/shop/billing/compare/failed-payment-log",
    review: true,
    prompt:
      "Please log every failed payment with its reason. Make sure the card number never ends up in the log, not even in part. This must work for all three providers.",
    run: { work: 23, tokens: [194_000, 11_300] },
  },
  {
    days: 9,
    at: [9, 0],
    from: "Mo",
    to: "Femi",
    title: "Try the new deploy script",
    done: "The new deploy script ran on staging, with a note of anything that broke.",
    needs: "email",
    handed: "Mo <mo@shop.example.test> | New deploy script on staging: one step to fix",
    prompt:
      "Can you try the new deploy script on staging? Quick run, nothing big. If something breaks, maybe just note it and try again later.",
    run: { work: 14, tokens: [52_000, 2_400], said: ["Try it twice if possible."] },
  },
  {
    days: 8,
    at: [14, 40],
    from: "Ash",
    to: "Priya",
    title: "Find the slow report query",
    done: "The slow query of the monthly report is named, with its time and its plan.",
    needs: "file",
    handed: "slow-report-query.md",
    prompt:
      "The monthly report is kind of slow. Maybe find the slow query? Just tell me which one for now, I guess, but also how slow, probably with the plan.",
    run: { work: 22, tokens: [211_000, 9_800] },
  },
  {
    days: 7,
    at: [11, 30],
    from: "Bob",
    to: "Cleo",
    title: "Update every help page that names the old checkout",
    done: "No help page names the old checkout, and every screenshot is new.",
    needs: "link",
    handed: "https://shop-web.example.test/help/checkout",
    prompt:
      "Please update every help page that names the old checkout. Make sure the screenshots are the new ones, all of them, and never link to a page that is gone.",
    run: { work: 25, tokens: [67_000, 4_900] },
  },
  {
    days: 6,
    at: [10, 20],
    from: "Ash",
    to: "Mo",
    title: "Check the backups ran",
    done: "Last night's backups ran, at the size expected.",
    needs: "link",
    handed: "https://shop-web.example.test/admin/backups/last-night",
    prompt:
      "Maybe check the backups ran last night? Just a look, I guess. Probably fine, but also check the size looks right.",
    hand: "They ran; the size is as the night before.",
  },
  {
    days: 5,
    at: [15, 10],
    from: "Bob",
    to: "Femi",
    title: "Test the new search on a phone",
    done: "Every filter of the new search was tried on a phone, on a slow connection too.",
    needs: "file",
    handed: "search-on-a-phone.md",
    prompt:
      "Please test the new search on a phone. Make sure every filter works. Always try it with a slow connection as well. Exactly as a customer would.",
    run: { work: 19, tokens: [74_000, 3_600], changed: true },
  },
  {
    days: 4,
    at: [9, 40],
    from: "Priya",
    to: "Rosa",
    title: "Shorten the refund email",
    done: "The refund email holds the amount and the date, and little else.",
    needs: "github:pr-open",
    handed: "https://git.example.test/shop/shop-web/pull/489",
    prompt: "Shorten the refund email. Keep the amount and the date. Only those.",
    run: { work: 6, tokens: [18_000, 1_300] },
  },
];

/** The days before the demo's own day that the history reaches back. */
export const HISTORY_DAYS = 58;

/**
 * That time `days` days before `now`'s day, in local time; a Saturday moves back to its Friday, a
 * Sunday on to its Monday. A person's Spots are at least two days apart, so they keep their order.
 */
export function pastOf(now = new Date()) {
  return (days, hour, minute) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
    if (day.getDay() === 6) day.setDate(day.getDate() - 1);
    if (day.getDay() === 0) day.setDate(day.getDate() + 1);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).toISOString();
  };
}

/**
 * What the files handed back in the history hold (unit S40), by name; a picture (.png) is drawn
 * from its name. Made here, never fetched.
 */
const FILES = {
  "checkout-browsers.csv": [
    "browser,version,saved_card,new_card",
    "Chrome,131,passed,passed",
    "Firefox,133,passed,passed",
    "Safari,18.1,passed,passed",
    "Safari,15.6,passed,failed: the card form does not show",
    "Edge,131,passed,passed",
  ],
  "failed-payments-by-card.csv": [
    "card,failed,of_all,most_common_reason",
    "Visa,212,1.9%,insufficient funds",
    "Mastercard,148,2.1%,insufficient funds",
    "Amex,37,3.4%,declined by the bank",
    "Other,11,2.6%,expired card",
  ],
  "invoice-layout-notes.md": [
    "# The new invoice layout, on three small accounts",
    "",
    "- Looks right on all three, on screen and printed.",
    "- Off: the VAT line wraps when the shop's name is long (Hartley & Co).",
    "- Off: a refund shows as a negative line, not under its own heading.",
  ],
  "refunds-against-bank.csv": [
    "date,refunds,amount,bank_amount,matches",
    "Mon,41,1802.40,1802.40,yes",
    "Tue,38,1655.10,1655.10,yes",
    "Wed,52,2290.75,2290.75,yes",
    "Thu,47,2014.00,2014.00,yes",
    "Fri,44,1931.65,1931.65,yes",
    "Sun,2,58.00,58.00,yes",
  ],
  "payout-export-check.csv": [
    "account,rows,currency_column,order_kept",
    "Hartley & Co,412,EUR,yes",
    "North Pine,96,GBP,yes",
    "Lumen Goods,1204,EUR,yes",
  ],
  "refunds-by-week.csv": [
    "week,refunds,amount",
    "44,188,8114.20",
    "45,201,8690.35",
    "46,173,7420.90",
    "47,226,9873.10",
  ],
  "checkout-feedback.md": [
    "# What people said about the new checkout, the last two weeks",
    "",
    "- Faster, and the saved card is remembered (most of the good words).",
    "- The coupon field is hard to find on a phone.",
    "- Two people lost their basket after signing in.",
  ],
  "slow-report-query.md": [
    "# The monthly report's slow query",
    "",
    "The refunds by shop query: 41 s on last month's data.",
    "It scans all of orders: there is no index on orders.created_at.",
  ],
  "search-on-a-phone.md": [
    "# The new search on a phone",
    "",
    "- Every filter works, on a fast and a slow connection.",
    "- On a slow connection the price filter takes 4 s to apply; nothing shows it is busy.",
  ],
};

/**
 * What was handed back for a Spot of the history, as the receiver's desk would have checked it, of
 * the kind it needs (unit S40): a link or a pull request's address, an email's line, or a file the
 * receiver uploads at the hub (`upload`) at `at`.
 */
async function handedBack(spot, receiver, upload, at) {
  const kind = spot.needs;
  const of = (ask, value, checked = true) => ({
    kind,
    value,
    ok: true,
    ask,
    label: LABELS[kind],
    checked,
  });
  if (kind === "file")
    return of("file", await upload(receiver, spot.handed, FILES[spot.handed] ?? [], at));
  if (kind === "email") return of("text", spot.handed, false);
  return of("link", spot.handed);
}

/**
 * Makes the history. `send`, `move`, `execute`, `reach`, `hubHas` and `upload` are the examples' own
 * (tools/examples.mjs): `move` goes through a desk for Ash and Bob, and to the hub for everyone
 * else; `labelled(who)` says whether `who` sends at the hub directly, giving each kind's label.
 */
export async function seedHistory({
  past,
  send,
  move,
  execute,
  reach,
  hubHas,
  upload,
  labelled,
  idOf,
}) {
  for (const spot of HISTORY) {
    const sentAt = past(spot.days, ...spot.at);
    const proofs = [spot.needs];
    const review = spot.review ?? false;
    let task = await send(spot.from, spot.to, sentAt, {
      title: spot.title,
      prompt: spot.prompt,
      done: spot.done,
      proofs,
      review,
    });
    let at = sentAt;
    let receiver = spot.to;
    if (spot.back) {
      at = after(at, 40);
      await move(receiver, task, "reject", { reason: spot.back.reason }, at);
      at = after(at, 90);
      // Sent again as the box sends it (apps/web/src/taskbox/TaskBox.tsx): every field.
      task = await move(
        spot.from,
        task,
        "revise",
        {
          title: spot.title,
          prompt: spot.back.again,
          done: definitionOf(spot.done, proofs, labelled(spot.from)),
          fileIds: [],
          review,
        },
        at,
      );
    }
    if (spot.pass) {
      at = after(at, 25);
      await move(receiver, task, "pass", { to: idOf(spot.pass) }, at);
      receiver = spot.pass;
    }
    const prompt = spot.back?.again ?? spot.prompt;
    if (spot.desk) {
      // Ash or Bob runs it on their desk with the scripted agent: pretend figures, the run's clock.
      // It asks for a link, which the agent's marks give, so it ends done with no file to look at.
      const { work, tokens } = spot.run;
      const started = after(at, 30);
      const run = await execute(receiver, task, {
        where: receiver === "Bob" ? "shop-web" : "billing",
        at: started,
        pretend: {
          workMs: work * MINUTE,
          tokensIn: tokens[0],
          tokensOut: tokens[1],
          costUsd: Math.round(((tokens[0] * 3 + tokens[1] * 15) / 1e6) * 100) / 100,
        },
        marks: `[link: ${spot.handed}]`,
        ...(spot.changed ? { prompt: spot.changed } : {}),
      });
      await reach(receiver, run, "done");
      if (review) {
        await hubHas(receiver, task, "in-review");
        await move(spot.from, task, "sign-off", {}, after(started, work + 50));
      }
      continue;
    }
    if (spot.hand) {
      const by = after(at, 120);
      await move(
        receiver,
        task,
        "done-by-hand",
        { summary: spot.hand, artifact: await handedBack(spot, receiver, upload, after(by, -2)) },
        by,
      );
      continue;
    }
    const { work, tokens, said = [], answered = [], changed = false } = spot.run;
    const runPrompt = changed ? `${prompt}\n\nStart with what is written down already.` : prompt;
    const started = after(at, 35);
    const ended = after(started, work);
    await move(receiver, task, "start", { runPrompt }, started);
    const middle = after(started, Math.max(1, Math.floor(work / 2)));
    const artifact = await handedBack(spot, receiver, upload, ended);
    await move(
      receiver,
      task,
      "finish",
      {
        outcome: "done",
        summary: "Done as asked.",
        proofs: [artifact],
        usage: {
          workMs: work * MINUTE,
          turns: 1 + said.length + answered.length,
          tokensIn: tokens?.[0] ?? null,
          tokensOut: tokens?.[1] ?? null,
        },
        agent: tokens ? "Claude Code" : "Codex",
        startedAt: started,
        endedAt: ended,
        inputs: [
          ...said.map((text) => ({
            at: middle,
            by: idOf(receiver),
            kind: "message",
            text,
            about: null,
          })),
          ...answered.map((text) => ({
            at: middle,
            by: idOf(receiver),
            kind: "answer",
            text,
            about: "Which ones?",
          })),
        ],
      },
      ended,
    );
    // Sent with Review before done: in review, its sender signs it off within the hour.
    if (review) await move(spot.from, task, "sign-off", {}, after(ended, 50));
  }
}
