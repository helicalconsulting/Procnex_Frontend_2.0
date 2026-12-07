/**
 * Notification Buckets & Categorization Engine
 *
 * Categorizes notifications into distinct action buckets matching Screenshot 2:
 * e.g. "Vessel waiting for approval" -> "RFQ waiting for approval",
 * "Quotation waiting for approval", "Purchase invoice waiting for approval",
 * "RFQ approved & sent to vendors", "RFQ returned for revision".
 */

export type NotificationCategory =
  | 'ALL'
  | 'APPROVALS'
  | 'RFQS'
  | 'ORDERS'
  | 'PAYMENTS'
  | 'VENDORS'
  | 'SYSTEM';

export interface CategoryTab {
  id: NotificationCategory;
  label: string;
}

export const NOTIFICATION_CATEGORIES: CategoryTab[] = [
  { id: 'ALL', label: 'All' },
  { id: 'APPROVALS', label: 'Approvals' },
  { id: 'RFQS', label: 'RFQs' },
  { id: 'ORDERS', label: 'Orders' },
  { id: 'PAYMENTS', label: 'Payments' },
  { id: 'VENDORS', label: 'Vendors' },
  { id: 'SYSTEM', label: 'System' },
];

export interface NotificationBucketInfo {
  primaryCategory: NotificationCategory;
  matchedCategories: NotificationCategory[];
  categoryLabel: string;
  headline: string;       // Action title, e.g. "RFQ waiting for approval"
  subtitle: string;       // Descriptive sentence, e.g. "RFQ #RFQ-2090-0076 is waiting for approval."
  entityType: 'RFQ' | 'QUOTATION' | 'PO' | 'PAYMENT' | 'INVOICE' | 'VENDOR' | 'PR' | 'FORM' | 'CONTRACT' | 'SYSTEM';
  entityRef?: string;     // e.g. "RFQ-2090-0075"
  badgeTone: string;
  badgeLabel: string;
}

/**
 * Format relative time (e.g. "23m ago", "1d ago")
 */
export function formatTimeAgo(dateString?: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (isNaN(diffMs) || diffMs < 0) return 'Just now';

  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

/**
 * Strip emoji and extra symbols from string
 */
function cleanText(text: string): string {
  return text
    .replace(/^[\s\u200B-\u200D\uFEFF]*[⚠🔔🎉✔✓❌★⚡️]+\s*/u, '')
    .trim();
}

/**
 * Extract entity reference identifier from string (e.g. RFQ-2090-0075)
 */
function extractEntityRef(text: string): string | undefined {
  const match =
    text.match(/\b(RFQ-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(QTN-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(PO-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(PR[Q]?-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(PI-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(INV-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b((?:PAY|PV)-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(VND-[A-Z0-9_-]+)\b/i) ||
    text.match(/\b(CNT-[A-Z0-9_-]+)\b/i);
  return match ? match[1].toUpperCase() : undefined;
}

/**
 * Parse any notification into its category bucket, headline, and subtitle.
 */
export function getNotificationBucketInfo(
  rawTitle: string,
  rawMessage: string = '',
  rawRef: string = ''
): NotificationBucketInfo {
  const title = cleanText(rawTitle || '');
  const message = cleanText(rawMessage || '');
  const titleLower = title.toLowerCase();
  const msgLower = message.toLowerCase();
  const combined = `${titleLower} ${msgLower}`;

  const cleanRef = rawRef && rawRef !== '-' ? rawRef.replace(/^#+/, '') : '';
  const ref = cleanRef || extractEntityRef(`${title} ${message}`) || '';

  // 1. Detect Entity Type (Priority given to explicit title keywords)
  let entityType: NotificationBucketInfo['entityType'] = 'SYSTEM';
  let badgeLabel = 'System';
  let badgeTone = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300';
  let entityDisplayName = 'Item';

  if (titleLower.includes('purchase invoice') || titleLower.includes('invoice') || msgLower.includes('purchase invoice') || msgLower.includes('inv-')) {
    entityType = 'INVOICE';
    badgeLabel = 'Invoice';
    badgeTone = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    entityDisplayName = 'Purchase invoice';
  } else if (titleLower.includes('payment voucher') || titleLower.includes('voucher') || titleLower.includes('payment') || msgLower.includes('payment voucher')) {
    entityType = 'PAYMENT';
    badgeLabel = 'Payment';
    badgeTone = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    entityDisplayName = 'Payment voucher';
  } else if (titleLower.includes('quotation') || titleLower.includes('quote') || msgLower.includes('quotation') || msgLower.includes('qtn-')) {
    entityType = 'QUOTATION';
    badgeLabel = 'Quotation';
    badgeTone = 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800';
    entityDisplayName = 'Quotation';
  } else if (titleLower.includes('purchase order') || titleLower.includes('po ') || titleLower.includes('po#') || msgLower.includes('purchase order') || msgLower.includes('po-')) {
    entityType = 'PO';
    badgeLabel = 'Purchase Order';
    badgeTone = 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800';
    entityDisplayName = 'Purchase order';
  } else if (titleLower.includes('rfq') || msgLower.includes('rfq')) {
    entityType = 'RFQ';
    badgeLabel = 'RFQ';
    badgeTone = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800';
    entityDisplayName = 'RFQ';
  } else if (titleLower.includes('vendor') || titleLower.includes('onboarding') || msgLower.includes('vendor')) {
    entityType = 'VENDOR';
    badgeLabel = 'Vendor';
    badgeTone = 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-800';
    entityDisplayName = 'Vendor';
  } else if (titleLower.includes('requisition') || msgLower.includes('requisition') || msgLower.includes('pr-')) {
    entityType = 'PR';
    badgeLabel = 'Requisition';
    badgeTone = 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800';
    entityDisplayName = 'Purchase requisition';
  } else if (titleLower.includes('form') || msgLower.includes('form')) {
    entityType = 'FORM';
    badgeLabel = 'Form';
    badgeTone = 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800';
    entityDisplayName = 'Form';
  } else if (titleLower.includes('contract') || msgLower.includes('contract')) {
    entityType = 'CONTRACT';
    badgeLabel = 'Contract';
    badgeTone = 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800';
    entityDisplayName = 'Contract';
  }

  // 2. Action Category & Headline Determination (Screenshot 2 exact format)
  let headline = title;
  let subtitle = message;
  let primaryCategory: NotificationCategory = 'SYSTEM';
  const matchedCategories: NotificationCategory[] = ['ALL'];

  // Condition checks
  const isApprovedAndSent =
    combined.includes('approved & sent to vendors') ||
    combined.includes('approved and sent to vendors');

  const isPassedAllLevels =
    combined.includes('passed all internal approval levels') ||
    combined.includes('passed all approval levels') ||
    combined.includes('approval completed') ||
    combined.includes('fully approved');

  const isReturned =
    combined.includes('returned for revision') ||
    combined.includes('returned for level') ||
    combined.includes('returned for re-review') ||
    combined.includes('returned at level');

  const isAutoForwarded =
    combined.includes('auto-forwarded') ||
    combined.includes('autoforwarded');

  const isApprovalRequired =
    combined.includes('waiting for approval') ||
    combined.includes('approval required') ||
    combined.includes('requires approval') ||
    combined.includes('requires your approval') ||
    combined.includes('requires your review') ||
    combined.includes('pending approval') ||
    combined.includes('pending review') ||
    combined.includes('requires review') ||
    (combined.includes('approval (level') && !combined.includes('completed')) ||
    (combined.includes('level') && combined.includes('approval') && !isPassedAllLevels);

  // A. Approved & Sent to Vendors
  if (isApprovedAndSent) {
    headline = `${entityDisplayName} approved & sent to vendors`;
    primaryCategory = entityType === 'RFQ' ? 'RFQS' : 'APPROVALS';
    matchedCategories.push('APPROVALS', 'RFQS');
    if (!subtitle) {
      subtitle = ref ? `${entityDisplayName} #${ref} has passed all internal approval levels and has been sent to vendors.` : `${entityDisplayName} has been approved and sent to vendors.`;
    }
  }

  // B. Completed / Passed All Levels
  else if (isPassedAllLevels) {
    headline = `${entityDisplayName} approval completed`;
    primaryCategory = 'APPROVALS';
    matchedCategories.push('APPROVALS');
    if (entityType === 'RFQ') matchedCategories.push('RFQS');
    if (entityType === 'QUOTATION') matchedCategories.push('RFQS');
    if (entityType === 'PO') matchedCategories.push('ORDERS');
    if (entityType === 'PAYMENT' || entityType === 'INVOICE') matchedCategories.push('PAYMENTS');
    if (entityType === 'VENDOR') matchedCategories.push('VENDORS');

    if (!subtitle) {
      subtitle = ref ? `${entityDisplayName} #${ref} has passed all approval levels.` : `${entityDisplayName} has completed the approval chain.`;
    }
  }

  // C. Returned for Revision or Re-review
  else if (isReturned) {
    primaryCategory = 'APPROVALS';
    matchedCategories.push('APPROVALS');
    const isReReview = combined.includes('re-review') || combined.includes('re review');
    headline = isReReview ? `${entityDisplayName} returned for re-review` : `${entityDisplayName} returned for revision`;

    if (entityType === 'RFQ') matchedCategories.push('RFQS');
    if (entityType === 'QUOTATION') matchedCategories.push('RFQS');
    if (entityType === 'PO') matchedCategories.push('ORDERS');
    if (entityType === 'PAYMENT' || entityType === 'INVOICE') matchedCategories.push('PAYMENTS');
  }

  // D. Auto-Forwarded (Pending approval at next level)
  else if (isAutoForwarded && (combined.includes('now at level') || combined.includes('level 2') || combined.includes('level 3') || combined.includes('level 4') || combined.includes('waiting'))) {
    headline = `${entityDisplayName} waiting for approval`;
    primaryCategory = 'APPROVALS';
    matchedCategories.push('APPROVALS');
    if (entityType === 'RFQ') matchedCategories.push('RFQS');
    if (entityType === 'QUOTATION') matchedCategories.push('RFQS');
    if (entityType === 'PO') matchedCategories.push('ORDERS');
    if (entityType === 'PAYMENT' || entityType === 'INVOICE') matchedCategories.push('PAYMENTS');
  }

  // E. Pending Review / Approval (Screenshot 2 exact format: e.g. "Vessel waiting for approval")
  else if (isApprovalRequired) {
    headline = `${entityDisplayName} waiting for approval`;
    primaryCategory = 'APPROVALS';
    matchedCategories.push('APPROVALS');
    if (entityType === 'RFQ') matchedCategories.push('RFQS');
    if (entityType === 'QUOTATION') matchedCategories.push('RFQS');
    if (entityType === 'PO') matchedCategories.push('ORDERS');
    if (entityType === 'PAYMENT' || entityType === 'INVOICE') matchedCategories.push('PAYMENTS');
    if (entityType === 'VENDOR') matchedCategories.push('VENDORS');

    if (!subtitle || subtitle.length < 5) {
      subtitle = ref ? `${entityDisplayName} #${ref} is waiting for approval.` : `${entityDisplayName} is waiting for approval.`;
    }
  }

  // F. Vendor specific events
  else if (entityType === 'VENDOR' || combined.includes('vendor')) {
    primaryCategory = 'VENDORS';
    matchedCategories.push('VENDORS');

    if (combined.includes('accepted invitation') || combined.includes('accepted the onboarding')) {
      headline = 'Vendor waiting for approval';
      matchedCategories.push('APPROVALS');
    } else if (combined.includes('documents submitted') || combined.includes('onboarding document')) {
      headline = 'Vendor documents submitted';
      matchedCategories.push('APPROVALS');
    } else if (combined.includes('signed') && (combined.includes('agreement') || combined.includes('nda'))) {
      headline = 'Vendor signed agreement';
    } else if (combined.includes('banking') && combined.includes('update')) {
      headline = 'Vendor banking details updated';
    } else if (combined.includes('self-registration') || combined.includes('registered')) {
      headline = 'Vendor waiting for approval';
      matchedCategories.push('APPROVALS');
    } else {
      headline = title || 'Vendor notification';
    }
  }

  // G. RFQs and Quotations events
  else if (entityType === 'RFQ' || entityType === 'QUOTATION') {
    primaryCategory = 'RFQS';
    matchedCategories.push('RFQS');

    if (combined.includes('quotation received') || combined.includes('new quotation') || combined.includes('submitted quotation')) {
      headline = 'Quotation received from vendor';
    } else if (combined.includes('rfq created') || combined.includes('new rfq')) {
      headline = 'New RFQ created';
    } else {
      headline = title || 'RFQ update';
    }
  }

  // H. Purchase Orders events
  else if (entityType === 'PO') {
    primaryCategory = 'ORDERS';
    matchedCategories.push('ORDERS');

    if (combined.includes('po created') || combined.includes('purchase order created')) {
      headline = 'Purchase order created';
    } else if (combined.includes('dispatched') || combined.includes('dispatch note')) {
      headline = 'Purchase order dispatched';
    } else {
      headline = title || 'Purchase order update';
    }
  }

  // I. Payments and Invoices events
  else if (entityType === 'PAYMENT' || entityType === 'INVOICE') {
    primaryCategory = 'PAYMENTS';
    matchedCategories.push('PAYMENTS');

    if (combined.includes('invoice') && (combined.includes('submitted') || combined.includes('received'))) {
      headline = 'Vendor invoice submitted';
    } else if (combined.includes('payment voucher created') || combined.includes('draft payment voucher')) {
      headline = 'Payment voucher created';
    } else if (combined.includes('payment processed') || combined.includes('paid')) {
      headline = 'Payment processed';
    } else {
      headline = title || 'Payment update';
    }
  }

  // J. System
  else {
    primaryCategory = 'SYSTEM';
    matchedCategories.push('SYSTEM');
    headline = title || 'System Notification';
  }

  // Subtitle cleanup (ensure it reads like Screenshot 2: "Jain vessel (v123) is waiting for approval.")
  if (!subtitle || subtitle.trim() === headline.trim()) {
    if (ref) {
      subtitle = `${entityDisplayName} #${ref} is waiting for approval.`;
    } else {
      subtitle = title;
    }
  }

  const categoryTab = NOTIFICATION_CATEGORIES.find((c) => c.id === primaryCategory);

  return {
    primaryCategory,
    matchedCategories: Array.from(new Set(matchedCategories)),
    categoryLabel: categoryTab ? categoryTab.label : 'General',
    headline,
    subtitle,
    entityType,
    entityRef: ref ? ref.replace(/^#+/, '') : undefined,
    badgeTone,
    badgeLabel,
  };
}
