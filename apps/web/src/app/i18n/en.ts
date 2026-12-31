import type { Messages } from './pt-br';

function conversations(count: number | 'all', done: string): string {
  if (count === 'all') return `All conversations ${done}`;
  return count === 1
    ? `Conversation ${done}`
    : `${count.toLocaleString('en')} conversations ${done}`;
}

export const en: Messages = {
  common: {
    retry: 'Try again',
    backHome: 'Back to home',
    cancel: 'Cancel',
    close: 'Close',
  },
  shell: {
    navigation: 'Menu',
    openNavigation: 'Open menu',
    closeNavigation: 'Close menu',
    skipToContent: 'Skip to content',
  },
  inbox: {
    title: 'Inbox',
    emptyHeading: 'All caught up',
    emptyDescription: 'New messages show up here.',
  },
  starred: {
    title: 'Starred',
    emptyHeading: 'No starred conversations',
    emptyDescription: 'Star what you want to find quickly.',
  },
  sent: {
    title: 'Sent',
    emptyHeading: 'Nothing sent yet',
    emptyDescription: 'What you send shows up here.',
  },
  scheduled: {
    title: 'Scheduled',
    emptyHeading: 'Nothing scheduled',
    emptyDescription: 'What you schedule waits here until it is time to go out.',
  },
  archive: {
    title: 'Archive',
    emptyHeading: 'Nothing archived',
    emptyDescription: 'What you archive leaves the inbox and is kept here.',
  },
  all: {
    title: 'All mail',
    emptyHeading: 'No messages yet',
    emptyDescription: 'Messages from every folder except scheduled, spam and trash show up here.',
  },
  spam: {
    title: 'Spam',
    emptyHeading: 'No spam',
    emptyDescription: 'What you or the filter mark as spam comes here.',
  },
  trash: {
    title: 'Trash',
    emptyHeading: 'Trash is empty',
    emptyDescription: 'What you delete comes here and can be restored.',
  },
  mailboxes: {
    label: 'Mailboxes',
    all: 'All mailboxes',
    noneHeading: 'No mailboxes here yet',
    noneDescription:
      'Whoever manages Andoriko creates mailboxes and gives access in "Manage mailboxes".',
    unread: (total) => `${total.toLocaleString('en')} unread`,
    problems: (total) => `${total.toLocaleString('en')} with a problem`,
  },
  mailList: {
    label: (folder) => `Conversations in ${folder}`,
    loading: 'Loading conversations',
    loadingMore: 'Loading more conversations',
    moreFailed: 'Could not load the rest.',
    failedHeading: 'Could not load the conversations',
    failedDescription: 'The server did not answer as expected. Try again.',
    offlineHeading: 'No connection',
    offlineDescription: 'Check your internet connection and try again.',
    refresh: 'Refresh',
    refreshFailed: 'Could not refresh. The list may be out of date.',
    arrived: (total) =>
      total === 1 ? '1 conversation arrived' : `${total.toString()} conversations arrived`,
    onlyUnread: 'Unread only',
    noUnreadHeading: 'Nothing unread',
    noUnreadDescription: 'You have read everything here.',
    showAll: 'Show all',
    unread: 'Unread',
    attachments: 'Has attachments',
    messages: (total) => `${total.toString()} messages`,
    to: (people) => `To: ${people}`,
    noSender: 'Unknown sender',
    noSubject: 'No subject',
    unreadable: 'This message could not be read.',
    star: 'Star',
    select: (subject) => `Select ${subject}`,
    problem: { failed: 'Not sent', unknown: 'May not be sent', bounced: 'Not delivered' },
  },
  mailSearch: {
    label: 'Search mail',
    placeholder: 'Search, or from:ana subject:invoice',
    action: 'Search',
    clear: 'Clear search',
    scope: 'Where to search',
    noneHeading: 'Nothing found',
    noneDescription:
      'Check the words or search all mail. To match the start of a word, use *, as in invo*.',
  },
  mailActions: {
    label: 'Actions',
    selectAll: 'Select the loaded conversations',
    selected: (total) => `${total.toLocaleString('en')} selected`,
    wholeSelected: 'All selected',
    onlyLoaded: (total) => `The ${total.toLocaleString('en')} loaded conversations are selected.`,
    selectWhole: (folder) => `Select everything in ${folder}`,
    clear: 'Clear selection',
    more: 'More actions',
    read: 'Mark as read',
    unread: 'Mark as unread',
    archive: 'Archive',
    inbox: 'Move to inbox',
    notSpam: 'Not spam',
    restore: 'Restore',
    spam: 'Mark as spam',
    trash: 'Delete',
  },
  mailDone: {
    undo: 'Undo',
    archive: (count) => conversations(count, 'archived'),
    inbox: (count) => conversations(count, 'moved to the inbox'),
    spam: (count) => conversations(count, 'marked as spam'),
    trash: (count) => conversations(count, 'moved to the trash'),
    read: (count) => conversations(count, 'marked as read'),
    unread: (count) => conversations(count, 'marked as unread'),
    partial: 'Only some conversations changed.',
    failed: 'Could not finish. Nothing changed.',
    undoFailed: 'Could not undo everything.',
  },
  drafts: {
    title: 'Drafts',
    emptyHeading: 'No drafts',
    emptyDescription: 'What you start writing is kept here.',
    noRecipients: 'no recipient',
    noSubject: 'No subject',
    failed: 'Could not open the drafts.',
    discard: (subject) => `Delete draft: ${subject}`,
  },
  answers: {
    label: (person) => `Reply to the message from ${person}`,
    reply: 'Reply',
    replyAll: 'Reply all',
    forward: 'Forward',
    failed: 'Could not open the reply. Check your connection and try again.',
    title: { reply: 'Reply', forward: 'Forward' },
  },
  compose: {
    write: 'Write',
    title: 'New message',
    from: 'From',
    to: 'To',
    cc: 'Cc',
    bcc: 'Bcc',
    addCc: 'Add Cc',
    addBcc: 'Add Bcc (hidden copy)',
    subject: 'Subject',
    body: 'Message',
    send: 'Send',
    discard: 'Delete draft',
    close: 'Save and close',
    expand: 'Fill the screen',
    shrink: 'Back to the smaller size',
    saving: 'Saving',
    saved: 'Saved',
    failed: 'Not saved',
    closed: 'Draft saved',
    discarded: 'Draft deleted',
    discardFailed: 'Could not delete the draft.',
    openFailed: 'This draft did not open. It may have been sent or deleted.',
    loadFailed: 'Could not open the editor. Reload the page.',
    sent: 'Message sent',
    undo: 'Undo',
    undone: 'Sending undone',
    scheduled: (moment) => `Scheduled for ${moment}`,
    schedule: {
      action: 'Schedule send',
      title: 'Schedule send',
      tomorrow: (time) => `Tomorrow, ${time}`,
      monday: (time) => `Monday, ${time}`,
      time: 'Time',
      previous: 'Previous month',
      next: 'Next month',
      outOfRange: 'Pick a time from now on, within a year.',
      confirm: 'Schedule',
    },
    undoLate: 'Too late to undo: the message is already out.',
    undoFailed: 'Could not undo. Check Sent to see if the message went out.',
    invalidAddress: 'Incomplete or invalid address',
    removeRecipient: (person) => `Remove ${person}`,
    recipientsAdded: (people) => `Added: ${people.join(', ')}`,
    recipientRemoved: (person) => `Removed: ${person}`,
    conflict: {
      changed: 'This draft was changed in another tab. What you wrote here was not saved.',
      missing: 'This draft was sent or deleted in another tab.',
    },
    signature: 'Signature',
    removeSignature: 'Remove the signature from this message',
    addSignature: 'Add signature',
    quote: {
      wrote: (date, person) => `On ${date}, ${person} wrote:`,
      forwarded: 'Forwarded message',
      from: 'From',
      date: 'Date',
      subject: 'Subject',
      to: 'To',
      cc: 'Cc',
      label: 'Quoted text',
      remove: 'Remove quoted text',
      remoteImages: 'Images from outside are not shown here, but they go in the message.',
      attachments: 'Attachments from the original message',
      removeAttachment: (name) => `Remove ${name}`,
    },
    files: {
      attach: 'Attach files',
      label: 'Attachments',
      unnamed: 'Unnamed file',
      uploading: 'Uploading the attachments',
      attached: (count) => (count === 1 ? '1 file attached' : `${count.toString()} files attached`),
      failed: 'Not uploaded',
      retry: (name) => `Try again: ${name}`,
      uploadFailed: (name) => `“${name}” was not attached. Open the draft and try again.`,
      removeFailed: (name) => `Could not remove “${name}”.`,
      tooLarge: (names) =>
        `Did not fit: ${names.join(', ')}. A file sent as a link can have up to 95 MB.`,
      imageTooLarge: (names) =>
        `Did not fit: ${names.join(', ')}. Attachments and images can add up to 18 MB per message.`,
      asLink: (days) => `goes as a link, for ${days.toString()} days`,
      heading: (date) => `Files by link, available until ${date}:`,
      lost: 'The attachments and images left with the other draft. Add them again.',
    },
    suppressed: {
      title: 'Send anyway?',
      bounced: (people: string[]) =>
        people.length === 1
          ? `A message to ${people.join()} was returned before: the address may no longer exist.`
          : `Messages to ${people.join(', ')} were returned before: the addresses may no longer exist.`,
      complained: (people: string[]) =>
        people.length === 1
          ? `${people.join()} has marked a message of yours as spam.`
          : `${people.join(', ')} have marked messages of yours as spam.`,
      risk: 'Insisting may send future emails from your domain to spam.',
      confirm: 'Send',
      cancel: 'Back',
    },
    keepMine: 'Save mine as new',
    useOther: 'See the other version',
    errors: {
      noRecipients: 'Add at least one recipient.',
      invalidRecipients: 'Fix the marked recipients before sending.',
      tooManyRecipients: 'A message can have up to 50 recipients.',
      senderNotAllowed: 'You cannot send from this address. Choose another one.',
      tooLarge: 'The message is over 18 MB. Remove an attachment or the quoted text.',
      attachmentMissing: 'One of the attachments is no longer available. Remove it to send.',
      uploading: 'The attachments are still uploading. Send when they finish.',
      uploadFailed: 'A file was not uploaded. Try again or remove it to send.',
      sourceMissing:
        'The original message is no longer available. Remove its quoted text and attachments to send.',
      invalidSendTime: 'That time has passed. Pick another one.',
      unknown: 'Could not send. Your text is still here: try again.',
    },
  },
  editor: {
    tools: 'Formatting',
    strong: 'Bold',
    em: 'Italic',
    underline: 'Underline',
    strike: 'Strikethrough',
    bullet_list: 'List',
    ordered_list: 'Numbered list',
    blockquote: 'Quote',
    link: 'Add link',
    unlink: 'Remove link',
    image: 'Add image',
    imageDescription: 'Image description, for those who cannot see it',
    linkAddress: 'Link address',
    addLink: 'Add',
    linkInvalid: 'Write a full address, such as example.com.',
  },
  commands: {
    title: 'Commands',
    placeholder: 'What do you want to do?',
    empty: 'No commands found',
    goTo: 'Go to',
    settings: 'Settings',
    mail: 'Email',
    search: 'Search email',
    next: 'Next conversation',
    previous: 'Previous conversation',
  },
  conversation: {
    label: 'Conversation',
    loading: 'Opening the conversation',
    failedHeading: 'Could not open the conversation',
    failedDescription: 'Check your connection and try again.',
    missingHeading: 'Conversation not found',
    missingDescription: 'It may have been removed.',
    close: 'Close conversation',
    listWidth: 'List width',
    truncated: 'This conversation is long: the oldest messages are not shown here.',
  },
  message: {
    isNew: 'New',
    to: (people) => `to ${people}`,
    noRecipients: 'no recipient given',
    loading: 'Loading the message',
    failed: 'Could not load the message.',
    content: (subject) => `Message: ${subject}`,
    empty: 'This message has no text.',
    unreadable: 'This message could not be read. Download the original to open it elsewhere.',
    truncated: 'The message is too large and part of it is missing. The original is complete.',
    showQuote: 'Show quoted text',
    hideQuote: 'Hide quoted text',
    showDetails: 'Details',
    from: 'From',
    toLabel: 'To',
    cc: 'Cc',
    bcc: 'Bcc',
    replyTo: 'Reply to',
    sentAt: 'Sent',
    receivedAt: 'Received',
    size: 'Size',
    downloadOriginal: 'Download original',
    verified: 'Verified',
    verifiedHint: 'The domain confirms it sent this message.',
    unverified: 'Not verified',
    unverifiedHint: 'The domain gives no way to confirm the sender.',
    failedCheck:
      'This message may be fake: the domain says it did not send it. Do not open links or attachments before checking with the person.',
    checks: { pass: 'passed', fail: 'failed', none: 'no result' },
  },
  sending: {
    pending: 'Sending',
    retrying: 'Not sent yet. We will try again.',
    unknown:
      'We do not know if this message was sent. Check with the recipient before sending it again.',
    scheduled: (moment) => `Goes out on ${moment}.`,
    now: 'Send now',
    again: 'Send again',
    edit: 'Edit',
    cancel: 'Cancel and edit',
    requested: 'Sending the message',
    requestFailed: 'Could not send. Try again.',
    alreadySent: 'The message is already out.',
    editFailed: 'Could not open the message for editing. Try again.',
    failed: {
      sender_not_configured: 'Not sent: the domain of your address is not ready for sending.',
      credential_refused:
        'Not sent: the provider refused the key or password. Check the sending settings.',
      recipient_refused: 'Not sent: one of the recipients was refused.',
      limit_reached: 'Not sent: the account reached its sending limit.',
      too_large: 'Not sent: the message is too large.',
      account_suspended: 'Not sent: the provider suspended sending for the account.',
      rejected: 'Not sent: the provider refused the message.',
      unavailable: 'Not sent: the sending provider did not respond.',
    },
    bounced: (people) => `Did not reach ${people}. The reason is in the details.`,
    delivery: {
      delayed: 'delayed, still trying',
      delivered: 'delivered',
      bounced: 'returned',
      complained: 'marked as spam by the recipient',
    },
    deliveryLabel: 'Delivery',
  },
  images: {
    blocked: 'Outside images are blocked because they can reveal that you opened the message.',
    show: 'Show images',
    always: (address) => `Always show from ${address}`,
    stop: 'Stop showing images from this sender',
    loading: 'Loading images',
    failed: (total) =>
      total === 1 ? '1 image did not load.' : `${total.toString()} images did not load.`,
    trustFailed: 'Could not save the choice.',
  },
  attachments: {
    title: (total) => (total === 1 ? '1 attachment' : `${total.toString()} attachments`),
    unnamed: (position) => `Attachment ${position.toString()}`,
    download: (name) => `Download ${name}`,
    risky: 'Can run something on your device',
  },
  health: {
    title: 'Installation status',
    loading: 'Checking the installation',
    database: 'Database',
    storage: 'Files',
    ok: 'Working',
    unavailable: 'Unavailable',
    errorHeading: 'Could not check the installation',
    errorDescription: 'Check your connection and that the Worker is deployed.',
  },
  email: {
    label: 'Email',
    invalid: 'Enter a valid email',
  },
  password: {
    label: 'Password',
    show: 'Show password',
    hide: 'Hide password',
    required: 'Enter your password',
    newHint: (minimum) => `At least ${minimum.toString()} characters. A phrase works.`,
    tooShort: (minimum) => `Use between ${minimum.toString()} and 128 characters`,
  },
  setup: {
    title: 'Set up Andoriko',
    description: 'Create the account that owns this installation.',
    code: 'Setup code',
    codeHint: 'Shown at the end of the installation. Works once.',
    codeInvalid: 'Check the code: it has at least 20 letters and numbers',
    name: 'Name',
    nameInvalid: 'Enter your name, up to 80 characters',
    emailHint: 'Used to sign in. It can be from another service.',
    action: 'Create account and sign in',
  },
  signIn: {
    title: 'Sign in',
    action: 'Sign in',
    passkey: 'Sign in with a passkey',
  },
  secondFactor: {
    title: 'Two-step verification',
    description: 'Open your authenticator app and enter the code for Andoriko.',
    code: 'Code',
    codeHint: 'Without the app, use a recovery code.',
    codeInvalid: 'Enter the 6 digits or a complete recovery code',
    action: 'Confirm',
    back: 'Back',
  },
  recover: {
    title: 'Recover your account',
    description:
      'Use the key you saved during setup. Two-step verification is turned off, passkeys are removed and all sessions are ended.',
    link: 'I cannot sign in',
    action: 'Change password and sign in',
    back: 'Back to sign in',
  },
  forgotPassword: {
    title: 'Change your password',
    description: 'We send a link to the recovery email you confirmed in Security.',
    emailHint: 'The email you sign in with.',
    action: 'Send link',
    useKey: 'Use the recovery key',
    sentHeading: 'Check your email',
    sentDescription: (minutes: number) =>
      `If the account has a confirmed recovery email, the link arrives there shortly and works for ${minutes.toString()} minutes. If it does not arrive, use the recovery key.`,
  },
  resetPassword: {
    title: 'Choose another password',
    description: 'Every session ends. Two-step verification and passkeys stay as they are.',
    action: 'Change password',
    doneHeading: 'Password changed',
    doneDescription: 'Sign in with the new password.',
    invalidDescription: 'Each link works once and for a short time. Ask for another to continue.',
    askAgain: 'Ask for another link',
  },
  confirmRecoveryEmail: {
    title: 'Confirm the recovery email',
    description:
      'This address will receive the link to change the account password. Confirm only if you asked for it.',
    action: 'Confirm',
    doneHeading: 'Email confirmed',
    doneDescription: 'If you forget the password, the link to change it goes there.',
    open: 'Open Andoriko',
    invalidDescription: 'Ask for another one in Security, in your account.',
  },
  emailLink: { invalidHeading: 'Link expired or already used' },
  recoveryEmail: {
    title: 'Recovery email',
    description: 'Receives the link to change the password, if you forget it.',
    label: 'Email',
    newLabel: 'Change to another email',
    hint: 'Use one you can open without signing in to Andoriko.',
    send: 'Send link',
    pending: (email: string) =>
      `Open the link sent to ${email}. The address only works after that.`,
    remove: 'Remove email',
    removeWarning: 'Without it, only the recovery key changes a forgotten password.',
  },
  recoveryKey: {
    title: 'Save your recovery key',
    description:
      'It lets you back in without the password or the authenticator app. It will not be shown again.',
    label: 'Recovery key',
    invalid: 'The key has 32 letters and numbers',
  },
  recoveryCodes: {
    title: 'Save your recovery codes',
    description: 'Each code replaces the authenticator app once. They will not be shown again.',
  },
  savedValues: {
    copy: 'Copy',
    download: 'Download file',
    copied: 'Copied.',
    copyFailed: 'Could not copy. Select the text or download the file.',
    done: 'I saved it',
  },
  security: {
    title: 'Security',
    on: 'On',
    off: 'Off',
    totp: 'Two-step verification',
    totpDescription: 'Asks for a code from your authenticator app in addition to the password.',
    codesLeft: (total) =>
      total === 1 ? '1 recovery code left.' : `${total.toString()} recovery codes left.`,
    enableTotp: 'Turn on',
    disableTotp: 'Turn off verification',
    disableTotpWarning: 'The password alone will be enough to sign in.',
    renewCodes: 'Generate new codes',
    renewCodesWarning: 'The previous codes stop working.',
    keyDescription: 'Recovers the account without the password or the authenticator app.',
    renewKey: 'Generate new key',
    renewKeyWarning: 'The previous key stops working.',
  },
  passkeys: {
    title: 'Passkeys',
    description:
      'Sign in with your device biometrics or PIN, without a password or code. Works only at the address of this installation.',
    unsupported: 'This browser does not support passkeys.',
    add: 'Add a passkey',
    name: 'Name',
    nameHint: 'So you can recognize it later. E.g. Laptop.',
    nameInvalid: 'Enter a name with up to 60 characters',
    create: 'Continue',
    createdOn: (date) => `Created on ${date}.`,
    usedOn: (date) => `Last used on ${date}.`,
    neverUsed: 'Not used yet.',
    remove: 'Remove',
    removeTitle: (name) => `Remove passkey ${name}`,
    removeWarning: 'It stops signing in to this account. Then delete it from the device too.',
  },
  totp: {
    title: 'Turn on verification',
    description: 'Scan the QR code with an authenticator app and enter the generated code.',
    qrLabel: 'QR code for the authenticator app',
    manual: 'If you cannot scan it, type this key into the app:',
    code: '6-digit code',
    codeInvalid: 'Enter the 6 digits',
    action: 'Turn on',
  },
  identity: {
    title: 'Confirm it is you',
    description: 'For your security, this action needs confirmation.',
    action: 'Confirm',
    passkey: 'Use a passkey',
  },
  account: {
    title: 'Account',
    profile: 'Profile',
    saveProfile: 'Save',
    profileSaved: 'Profile saved.',
    passwordDescription: 'Changing it ends your other sessions.',
    newPassword: 'New password',
    changePassword: 'Change password',
    passwordSaved: 'Password changed.',
  },
  picture: {
    title: 'Photo',
    ofPerson:
      'People on this installation see it next to your messages. The location and other data in the file are not stored.',
    ofMailbox:
      'People on this installation see it next to messages from this mailbox. Without one, the person’s photo is shown, if only one person uses the mailbox.',
    upload: 'Upload a photo',
    avatar: 'Create an avatar',
    remove: 'Remove photo',
    saving: 'Saving…',
    saved: 'Photo saved.',
    removed: 'Photo removed.',
    unreadable: 'This file could not be opened as an image. Try a JPEG, PNG or WebP.',
    notCreated: 'The browser could not create the image. Try another one.',
    removal: {
      title: 'Remove the photo?',
      warning: 'The initials will be shown instead.',
    },
    crop: {
      title: 'Adjust the photo',
      frame: 'Photo position',
      hint: 'Drag to position.',
      keyboardHint: 'On a keyboard, use the arrow keys.',
      zoom: 'Zoom',
      confirm: 'Save',
    },
    avatars: {
      title: 'Create an avatar',
      drawing: 'Drawing',
      drawings: {
        swallow: 'Swallow',
        envelope: 'Envelope',
        plane: 'Paper plane',
        boat: 'Boat',
        mountain: 'Mountain',
        leaf: 'Leaf',
        moon: 'Moon',
        cat: 'Cat',
      },
      color: 'Color',
      colors: {
        blue: 'Blue',
        sky: 'Light blue',
        night: 'Night blue',
        terracotta: 'Terracotta',
        clay: 'Light terracotta',
        cloud: 'Gray',
      },
      confirm: 'Save',
    },
  },
  notifications: {
    title: 'Notifications',
    description: 'Tells you on this device when a message arrives, even with the app closed.',
    enable: 'Turn on for this device',
    disable: 'Turn off for this device',
    showContent: 'Show sender and subject, on the lock screen too',
    needsInstall: 'On iPhone and iPad, notifications only work with the app installed.',
    unsupported: 'This browser does not support notifications.',
    blocked:
      'Notifications are blocked for this address. Allow them in the browser settings and open this page again.',
    refused:
      'The browser could not turn on notifications. On Brave, first turn on "Use Google services for push messaging", in Privacy and security.',
  },
  sessions: {
    title: 'Active sessions',
    description: 'Devices where your account is open.',
    device: (browser, system) => `${browser} on ${system}`,
    unknownDevice: 'Unknown device',
    details: (created, seen) => `Signed in on ${created}. Last used on ${seen}.`,
    current: 'This session',
    end: 'End',
    endOne: (device) => `End session ${device}`,
    endOthers: 'End the others',
    endOthersWarning: 'The other devices will need to sign in again.',
  },
  connection: {
    offline: 'Offline',
    description:
      'Andoriko opens without internet, but the messages stay on the server. The page comes back by itself when the connection does.',
  },
  updates: {
    ready: 'There is a new version of Andoriko.',
    action: 'Update app',
    blocked: 'The open message is not saved yet. Update after it is.',
  },
  install: {
    action: 'Install app',
    invitation: 'Install Andoriko to open it like an app.',
    steps: 'To install, tap Share and then "Add to Home Screen".',
    gotIt: 'Got it',
    done: 'App installed',
  },
  signOut: {
    action: 'Sign out',
    failed: 'Could not sign out. Try again.',
  },
  requestErrors: {
    invalidCredentials: 'Incorrect email or password.',
    invalidSecondFactor: 'Incorrect or already used code.',
    invalidRecoveryKey: 'Incorrect email or recovery key.',
    invalidPasskey: 'This passkey was not accepted. It may have been removed from the account.',
    passkeyExists: 'This device already has a passkey for this account.',
    passkeyNotConfirmed: 'The passkey was not confirmed. Try again.',
    confirmationRequired: 'Confirm your identity to continue.',
    credentialRefused: 'The provider refused the key or password. Nothing was saved.',
    providerUnreachable:
      'The provider did not respond as expected. Check the server and the port. Nothing was saved.',
    emailTaken: 'This email is already used by another account.',
    tokenRefused:
      'Cloudflare refused the token. Check that it was copied whole and is still valid. Nothing changed.',
    tokenIncomplete:
      'The token lacks a permission. Create another one with the button, which selects the right ones.',
    tokenWithoutDomains:
      'The token is valid but reaches no domain. Pick the domains when creating it.',
    cloudflareUnreachable: 'Cloudflare did not answer as expected. Try again in a while.',
    changeRejected:
      'Cloudflare did not accept the change. Check whether another email service still uses this domain.',
    previewOutdated:
      'What needs to change is no longer what you saw. Nothing changed. Check the new list and try again.',
    localAddress:
      'This address belongs to this installation. Use one you can open without signing in to Andoriko.',
    emailNotSent:
      'The link was not sent. An administrator needs to check, in Sending, that a domain can send.',
    addressTaken: 'This address already belongs to a mailbox.',
    domainUnknown: 'Only the owner can use a domain the installation does not have yet.',
    limitReached: 'This mailbox reached its limit. Remove one to add another.',
    invalidPicture: 'This photo was not accepted. Choose another image.',
    mailboxHasScheduled:
      'This mailbox has messages that have not gone out yet. Whoever scheduled them must cancel, or wait until they are sent.',
    accountDisabled: 'This account is disabled. Talk to whoever manages Andoriko.',
    personChanged: 'This account changed while you were deciding. Check the list and try again.',
    roleRequired: 'Your role does not allow this action.',
    invalidSetupCode: 'Incorrect setup code.',
    tooManyAttempts: (minutes) => `Too many attempts. Try again in ${minutes.toString()} min.`,
    unknown: 'Could not complete the request. Try again.',
  },
  unavailable: {
    title: 'No response from the server',
    description: 'Could not open your session. Check your connection and try again.',
  },
  sendingDomains: {
    title: 'Sending',
    description:
      'Where the email from each domain goes out. The choice applies to every mailbox of the domain, including what is already scheduled.',
    none: 'No domain to set up. A domain appears here once it has an address.',
    provider: 'Provider',
    apiKey: 'API key',
    apiKeyHint:
      'With a full access key, replies join the conversation. With a sending-only key, the first reply may open another conversation.',
    host: 'Server',
    hostInvalid: 'Enter an address like smtp.example.com.',
    port: 'Port',
    username: 'Username',
    usernameInvalid: 'Enter the username.',
    password: 'Password',
    credentialInvalid: 'Enter the key or password.',
    credentialStored: 'The stored one is never shown. To save, type it again.',
    notes: {
      cloudflare: 'No key needed. The domain must be turned on for sending in Cloudflare.',
      resend:
        'The domain must be verified in Resend. Deliveries and bounces only appear in the Resend dashboard.',
      smtp: 'The connection always uses TLS. A bounce arrives as an email in the sender mailbox.',
    },
    save: 'Save',
    saved: 'Provider saved.',
  },
  domains: {
    title: 'Domains',
    description:
      'What each domain needs to receive and send, checked on Cloudflare. Checking changes nothing.',
    addresses: (total: number) =>
      total === 0 ? 'No address here' : total === 1 ? '1 address' : `${total.toString()} addresses`,
    inactive: 'Inactive on Cloudflare',
    outOfReach: 'Out of the token reach',
    checksLabel: 'Checks',
    checkAgain: 'Check again',
    actions: {
      resolve: 'Fix',
      change: 'Change',
      turnOn: 'Turn on',
      turnOff: 'Turn off',
      confirm: 'Change on Cloudflare',
    },
    confirm: {
      route: {
        title: (address: string) => `Take ${address} to Andoriko?`,
        message: (today: string) =>
          `Today: ${today} New messages will only reach Andoriko. To go back, use the Cloudflare dashboard.`,
      },
      catchAll: {
        title: 'Take the general rule to Andoriko?',
        message: (today: string, domain: string) =>
          `Today: ${today} The change applies to every address of ${domain} without a rule of its own: Andoriko receives the ones in a mailbox and refuses the others. To go back, use the Cloudflare dashboard.`,
      },
      subaddressing: {
        on: {
          title: 'Turn on tags?',
          message: (domain: string) =>
            `It applies to every address of ${domain}, including the ones in other systems: name+tag@ will follow the rule of name@.`,
        },
        off: {
          title: 'Turn off tags?',
          message: (domain: string) =>
            `It applies to every address of ${domain}: name+tag@ will follow the general rule.`,
        },
      },
    },
    receiving: {
      title: (host: string) => `Receive at ${host}`,
      description:
        'Cloudflare will create the missing DNS records and protect all of them from editing. Nothing changes until you press the button.',
      blocked: 'Before turning on receiving, fix this on Cloudflare:',
      ready:
        'Receiving is on. The rest of the internet may take a few minutes to see the new records.',
      recordsLabel: 'DNS records',
      exists: 'Already there',
      willCreate: 'Will be created',
      missing: 'Missing',
      priority: (value: number) => `(priority ${value.toString()})`,
      unchanged:
        'The website, sending and the other records do not change. Each address still needs a rule to reach Andoriko.',
      connect: 'Turn on receiving',
      blockers: {
        inactive:
          'The domain is not active. Check whether the name servers were changed where it was bought.',
        domainFirst: (domain: string) =>
          `A subdomain only receives after the domain. Turn on receiving for ${domain} first.`,
        otherServers: (servers: string) =>
          `Another service receives the email today: ${servers}. Once its MX records are deleted, new messages stop arriving there. Save what you need first.`,
        otherSpf: (record: string) =>
          `There is already an SPF, and there can be only one: "${record}". Add "include:_spf.mx.cloudflare.net" to it, before the end.`,
      },
    },
    summary: (total: number) =>
      total === 0
        ? 'All good.'
        : total === 1
          ? '1 item needs attention.'
          : `${total.toString()} items need attention.`,
    levels: { ok: 'Good', warning: 'Attention', problem: 'Problem' },
    token: {
      title: 'Cloudflare access',
      missing:
        'A token lets Andoriko read and adjust your domains. It is optional: without it, everything is still possible from the command line.',
      active:
        'The token is stored encrypted and is never shown. It only reaches the domains picked when creating it.',
      refused:
        'Cloudflare no longer accepts the stored token. It expired, was deleted or lost permissions.',
      unreadable:
        'The stored token cannot be opened, because the encryption key changed. Store another one.',
      unreachable:
        'The token is stored, but Cloudflare did not answer just now. Try again in a while.',
      steps: [
        'Open Cloudflare with the button below. The permissions are already selected.',
        'Change "All Domains" to "Specified Domains" and pick only the ones Andoriko will use.',
        'Create the token, copy it and paste it here. Cloudflare shows it only once.',
      ],
      create: 'Create token on Cloudflare',
      label: 'Cloudflare token',
      invalid: 'Paste the whole token, without spaces',
      save: 'Check and store',
      remove: 'Remove token',
      removeTitle: 'Remove the token?',
      removeWarning:
        'Andoriko stops reading and adjusting your domains. Receiving and sending stay as they are. The token remains valid on Cloudflare until you delete it there.',
    },
    routes: {
      andoriko: 'Goes to Andoriko.',
      none: 'Off: an address without a rule is refused.',
      drop: 'Discards messages without telling the sender.',
      worker: (name: string) => `Goes to the Worker "${name}".`,
      forward: (name: string) => `Is forwarded to ${name}.`,
    },
    checks: {
      zone: {
        title: 'Domain on Cloudflare',
        detail:
          'The domain is not active. Check on Cloudflare whether the name servers were changed where it was bought.',
      },
      routing: {
        title: 'Receiving email',
        ready: 'Email Routing is active.',
        disabled: 'Email Routing is off, and the domain does not receive here.',
        misconfigured: 'Email Routing is on, but DNS records are missing.',
      },
      mx: {
        title: (host: string) => `Who receives for ${host}`,
        ok: 'The MX record points to Cloudflare.',
        elsewhere:
          'The MX record is missing or points to another service. Until that changes, messages do not reach Andoriko. A recent change may take a few minutes to show.',
      },
      sending: {
        title: (host: string) => `Sending from ${host}`,
        ok: 'The Cloudflare sending records are published.',
        off: (host: string) =>
          `Sending records are missing. To enable it, run "pnpm andoriko domain enable ${host}".`,
        other: (provider: string) => `Sends through ${provider}. The records are checked there.`,
      },
      dmarc: {
        title: (host: string) => `DMARC for ${host}`,
        missing:
          'There is no DMARC policy. Without it, Gmail and Outlook trust the messages less. Start with "v=DMARC1; p=none".',
        none: 'The policy only watches: a fake message in the name of the domain is still delivered. After checking what you send, change it to "quarantine" or "reject".',
        quarantine: 'Fake messages in the name of the domain go to spam.',
        reject: 'Fake messages in the name of the domain are refused.',
      },
      address: {
        ok: 'Messages reach Andoriko.',
        viaCatchAll: 'Messages reach Andoriko through the general rule of the domain.',
        noRule: 'No rule takes the messages to Andoriko, and they are refused.',
        diverted: (route: string, isCatchAll: boolean) =>
          isCatchAll
            ? `Does not reach Andoriko, because the general rule of the domain applies. ${route}`
            : `Does not reach Andoriko, because it has a rule of its own. ${route}`,
      },
      unknownAddress:
        'Has a rule to Andoriko but is not in any mailbox. Whoever writes to it gets a refusal. Add the address to a mailbox or delete the rule.',
      catchAll: 'General rule, for addresses without one',
      subaddressing: {
        title: (domain: string) => `Tags, like name+tag@${domain}`,
        on: 'On: they go to the same place as name@.',
        off: 'Off: they follow the general rule.',
      },
      rules: {
        title: 'Address rules',
        used: (total: number, limit: number) =>
          `${total.toString()} of ${limit.toString()} in use.`,
        many: (total: number, limit: number) =>
          `${total.toString()} of ${limit.toString()} in use. Before they run out, point the general rule to Andoriko: it refuses addresses that do not exist.`,
      },
    },
  },
  overview: {
    title: 'Overview',
    description: 'The activity of the whole installation, with nothing from the messages.',
    received: 'Received',
    sent: 'Sent',
    lastDays: (days: number) => `in the last ${days.toString()} days`,
    showTable: 'See the numbers by day',
    day: 'Day',
    unsent: (total: number) =>
      total === 1
        ? '1 message did not go out. Whoever sent it sees the warning and can try again.'
        : `${total.toLocaleString('en')} messages did not go out. Whoever sent them sees the warning and can try again.`,
    backupProblem: {
      failed: 'The last backup failed.',
      late: 'No backup has finished for more than two days.',
    },
    openBackup: 'See backups',
    failed: {
      title: (total: number) =>
        total === 1
          ? '1 received message failed'
          : `${total.toLocaleString('en')} received messages failed`,
      description: 'The original is stored, and trying again does not duplicate the message.',
      retryOne: (recipient: string) => `Try the message to ${recipient} again`,
      noMailbox: 'The address is not in any open mailbox. Add it to one to try again.',
    },
    outcomes: {
      title: 'What happened to the sent ones',
      description: 'One count per recipient, in the last 30 days.',
      delivered: 'Delivered',
      delayed: 'Delayed',
      bounced: 'Bounced',
      complained: 'Marked as spam',
      unknown: 'No news',
    },
    usage: {
      title: 'Cloudflare limits',
      databaseLabel: 'Database in use',
      database: (used: string, limit: string) => `Database: ${used} of ${limit}.`,
      month: (sent: string, included: string) =>
        `Sent by Andoriko this month: ${sent}. The paid plan includes ${included} emails per month, across every system of the account.`,
    },
    version: {
      title: 'Version',
      installed: (version: string) => `Andoriko ${version}.`,
      upToDate: 'This is the latest one.',
      unknown: 'Could not check for a new version right now.',
      available: (version: string) => `Version ${version} is available.`,
      notes: 'See what changed',
      howTo: 'Nothing changes by itself. To update, run in the folder you installed from:',
      howToByButton:
        'Nothing changes by itself. To update, open the repository that the button created, change the date at the end of README.md and commit.',
    },
  },
  backup: {
    title: 'Backup',
    description: (days: number) =>
      `One copy a day, with messages, attachments, mailboxes and people, kept for ${days.toString()} days. The last good one is never deleted.`,
    scope:
      'Copies are stored in another bucket (R2) of the same Cloudflare account. They protect against mistakes and defects, but not against losing the account.',
    secrets:
      'Sending credentials, the Cloudflare token and two-step verification are not included and must be set up again after restoring.',
    start: 'Back up now',
    download: 'Download',
    downloadOne: (date: string) => `Download the copy from ${date}`,
    downloadHint:
      'The downloaded file has the messages of every mailbox, with no password. Keep it somewhere safe. To use it, run "pnpm andoriko restore".',
    listHeading: 'Copies',
    emptyHeading: 'No copies yet',
    emptyDescription: 'The first one starts by itself within 15 minutes.',
    phases: {
      messages: 'Copying the messages',
      tables: 'Copying mailboxes, people and settings',
      files: 'Copying originals and attachments',
      check_parts: 'Checking the data',
      check_files: 'Checking the files',
    },
    complete: 'Done and checked',
    failures: {
      interrupted: 'It stopped halfway and was discarded.',
      damaged: (total: number) =>
        total === 1
          ? '1 item is different or missing in the bucket. The next backup copies it again.'
          : `${total.toLocaleString('en')} items are different or missing in the bucket. The next backup copies them again.`,
      error: 'Cloudflare did not answer as expected. Andoriko tries again in 6 hours.',
    },
    triggers: { automatic: 'Automatic', manual: 'Requested' },
    counts: (messages: number, files: number, size: string) =>
      `${messages.toLocaleString('en')} ${messages === 1 ? 'message' : 'messages'}, ${files.toLocaleString('en')} ${files === 1 ? 'file' : 'files'}, ${size}`,
  },
  managedMailboxes: {
    title: 'Manage mailboxes',
    description:
      'Every mailbox of the installation. Managing a mailbox does not show its messages: only people with access read them.',
    emptyHeading: 'No mailbox yet',
    emptyDescription: 'Create the first one below.',
    nobody: 'Nobody has access',
    noAddress: 'No address',
    create: 'Create mailbox',
    createDescription: 'After creating it, add the addresses and who will have access.',
    createAction: 'Create and continue',
    name: 'Mailbox name',
    rename: 'Rename',
    addresses: 'Addresses',
    addressesDescription:
      'With a Cloudflare token stored in Domains, a new address starts receiving right away. Without it, use "pnpm andoriko address add".',
    added: {
      ready: (address: string) => `${address} already receives in this mailbox.`,
      receiving_off: (address: string) =>
        `${address} is in the mailbox, but the domain does not receive through Cloudflare yet. The owner turns on receiving in Domains.`,
      elsewhere: (address: string) =>
        `${address} is in the mailbox, but its messages go somewhere else today. The owner decides the change in Domains.`,
      unknown: (address: string) =>
        `${address} is in the mailbox, but its rule could not be created on Cloudflare. The owner fixes it in Domains, or with "pnpm andoriko address add ${address}".`,
    },
    newAddress: 'New address',
    addressInvalid: 'Enter a full address, without the + sign',
    addAddress: 'Add address',
    removeAddress: {
      label: (address: string) => `Remove ${address}`,
      title: (address: string) => `Remove ${address}?`,
      warning:
        'New messages to it will be refused, and the sender gets a notice. The ones already received stay in the mailbox.',
      action: 'Remove',
    },
    access: 'Who has access',
    accessDescription:
      'Reads, organizes and sends from this mailbox. Every change goes to Activity.',
    hasAccess: 'Has access',
    include: 'Add',
    includeOne: (name: string) => `Add ${name}`,
    exclude: 'Remove access',
    excludeOne: (name: string) => `Remove access from ${name}`,
    includeSelf: {
      title: 'Add yourself to this mailbox?',
      warning: 'You will be able to read all of its messages. This is recorded in Activity.',
    },
    close: {
      heading: 'Delete the mailbox',
      title: (name: string) => `Delete ${name}?`,
      warning:
        'The mailbox disappears for everyone right away and starts refusing email. In 30 days its messages and files are erased; until then you can bring it back.',
      action: 'Delete mailbox',
    },
    closed:
      'Nobody can open this mailbox, and it refuses email. At the end of the period its messages and files are erased for good.',
    reopen: 'Bring back',
    missingHeading: 'Mailbox not found',
    missingDescription: 'It may have been erased at the end of the period.',
  },
  people: {
    title: 'People',
    description:
      'Who uses this installation. Managing it does not give access to messages: each mailbox has its own people.',
    self: 'You',
    role: 'Role',
    roles: { member: 'Member', admin: 'Admin', owner: 'Owner' },
    roleHints: {
      member: 'Uses the mailboxes they are added to.',
      admin: 'Also manages members, mailboxes and addresses.',
    },
    makeRole: { member: 'Make member', admin: 'Make admin', owner: 'Make owner' },
    disabled: 'Disabled',
    leavesOn: (date: string) => `Will be deleted on ${date}`,
    actions: (name: string) => `Actions for ${name}`,
    restore: 'Reactivate',
    leaving: {
      disabled: {
        action: 'Disable',
        title: (name: string) => `Disable ${name}?`,
        warning:
          'Their sessions end right away, and they cannot sign in until reactivated. What they already scheduled still goes out on time.',
      },
      deleting: {
        action: 'Delete',
        title: (name: string) => `Delete ${name}?`,
        warning:
          'Their sessions end right away. In 30 days the account, drafts and signatures are erased; until then you can reactivate it. Mailboxes and messages stay.',
      },
    },
    invite: 'Invite',
    inviteDescription: (days: number) =>
      `Creates a link that works once and expires in ${days.toString()} days. Send it only to the person who will use it: whoever opens the link creates the account.`,
    nameInvalid: 'Enter the name, up to 80 characters',
    createLink: 'Create link',
    link: 'Invite link',
    linkReady: (name: string) => `Invite for ${name} created. The link will not be shown again.`,
    copyLink: 'Copy link',
    copyFailed: 'Could not copy. Select the link and copy it.',
    pending: 'Open invites',
    expiresOn: (date: string) => `Expires on ${date}`,
    cancelInviteOf: (name: string) => `Cancel the invite for ${name}`,
  },
  invite: {
    title: 'Create your account',
    description: 'You were invited to use Andoriko.',
    invalidHeading: 'Invite expired or already used',
    invalidDescription: 'Ask the person who invited you for another link.',
    signedInHeading: 'You are already signed in',
    signedInDescription: 'Sign out and open the link again to use the invite.',
  },
  activities: {
    title: 'Activity',
    description:
      'Who changed what in the administration. It never shows subjects or message content, and nobody can delete it.',
    emptyHeading: 'No activity yet',
    emptyDescription: 'Changes made in the administration appear here.',
    older: 'Show older',
    sendingProviderChanged: (domain: string, provider: string) =>
      `Sending for ${domain} switched to ${provider}`,
    personInvited: (name: string, role: string) => `Invited ${name}. Role: ${role}`,
    inviteCancelled: (name: string) => `Cancelled the invite for ${name}`,
    personJoined: (role: string) => `Joined by invite. Role: ${role}`,
    personRoleChanged: (name: string, role: string) => `Changed the role of ${name} to ${role}`,
    personStatusChanged: {
      active: (name: string) => `Reactivated ${name}`,
      disabled: (name: string) => `Disabled ${name}`,
      deleting: (name: string) => `Marked ${name} for deletion`,
    },
    personDeleted: (name: string) => `The account of ${name} was erased at the end of the period`,
    backupRequested: 'Requested a backup',
    backupDownloaded: (date) => `Downloaded the backup from ${date}`,
    backupRestored: (date) => `The installation was restored from the backup of ${date}`,
    backupFailed: {
      interrupted: 'The backup stopped halfway',
      damaged: 'The backup did not pass the check',
      error: 'The backup failed',
    },
    deliveryRetried: (recipient: string) => `Tried the message to ${recipient} again`,
    receivingRequested: (host: string) => `Asked Cloudflare to turn on receiving for ${host}`,
    addressRouteRequested: (address: string, from: string) =>
      `Asked to take ${address} to Andoriko. Before: ${from}`,
    catchAllRequested: (domain: string, from: string) =>
      `Asked to take the general rule of ${domain} to Andoriko. Before: ${from}`,
    subaddressingRequested: {
      on: (domain: string) => `Asked to turn on tags for ${domain}`,
      off: (domain: string) => `Asked to turn off tags for ${domain}`,
    },
    cloudflareTokenChanged: {
      saved: 'Stored a Cloudflare token',
      removed: 'Removed the Cloudflare token',
    },
    mailboxCreated: (mailbox: string) => `Created the mailbox ${mailbox}`,
    mailboxRenamed: (mailbox: string, name: string) => `Renamed the mailbox ${mailbox} to ${name}`,
    mailboxPictureChanged: (mailbox: string) => `Changed the photo of the mailbox ${mailbox}`,
    mailboxPictureRemoved: (mailbox: string) => `Removed the photo of the mailbox ${mailbox}`,
    mailboxStatusChanged: {
      active: (mailbox: string) => `Brought back the mailbox ${mailbox}`,
      deleting: (mailbox: string) => `Marked the mailbox ${mailbox} for deletion`,
    },
    mailboxImportStarted: (mailbox) => `Imported messages into the mailbox ${mailbox}`,
    filterSaved: (mailbox) => `Saved a filter in the mailbox ${mailbox}`,
    filterRemoved: (mailbox) => `Removed a filter from the mailbox ${mailbox}`,
    senderBlocked: (mailbox) => `Blocked a sender in the mailbox ${mailbox}`,
    senderUnblocked: (mailbox) => `Unblocked a sender in the mailbox ${mailbox}`,
    mailboxSpamLevelChanged: (mailbox, level) =>
      `Set the spam filter of the mailbox ${mailbox} to ${level.toLowerCase()}`,
    mailboxRetentionChanged: {
      trash: (mailbox, days) =>
        days === null
          ? `Turned off the trash cleanup of the mailbox ${mailbox}`
          : `Set the trash cleanup of the mailbox ${mailbox} to ${days.toString()} days`,
      spam: (mailbox, days) =>
        days === null
          ? `Turned off the spam cleanup of the mailbox ${mailbox}`
          : `Set the spam cleanup of the mailbox ${mailbox} to ${days.toString()} days`,
    },
    mailboxExported: (mailbox) => `Exported the mailbox ${mailbox}`,
    mailboxDeleted: (mailbox: string) =>
      `The mailbox ${mailbox} was erased at the end of the period`,
    addressAdded: (address: string, mailbox: string) =>
      `Added ${address} to the mailbox ${mailbox}`,
    addressRemoved: (address: string, mailbox: string) =>
      `Removed ${address} from the mailbox ${mailbox}`,
    memberAdded: (name: string, mailbox: string) => `Gave ${name} access to the mailbox ${mailbox}`,
    memberRemoved: (name: string, mailbox: string) =>
      `Removed access to the mailbox ${mailbox} from ${name}`,
  },
  spamNotice: {
    automatic:
      'Andoriko moved this message to spam. If that is wrong, use "Not spam" so it can learn.',
    manual:
      'Someone with access to the mailbox marked this message as spam, or it was imported that way.',
    reasons: {
      blocked: 'The sender is blocked in this mailbox. Unblock it in Filters and blocking.',
      sender: 'Another message from this sender was marked as spam in this mailbox.',
      own_address: 'It claims to come from an address on this installation, but does not prove it.',
      failed_check: "The sender's domain denies that it sent this message.",
      words: 'The text looks like messages marked as spam in this mailbox.',
      hidden_address: 'The name shows a different address from the one that sent it.',
      risky_file: 'An attachment may run something when opened.',
      unverified: 'There is no way to confirm who sent it.',
      reply_elsewhere: 'A reply would go to another domain.',
    },
  },
  filters: {
    title: 'Filters and blocking',
    description:
      'What each mailbox does by itself with new messages. It applies to everyone with access to the mailbox.',
    mailbox: 'Mailbox',
    heading: 'Filters',
    explanation:
      'Every new message goes through all filters. If one archives and another deletes, it is archived. Messages moved to spam are left out.',
    none: 'No filters in this mailbox.',
    newFilter: 'New filter',
    editFilter: 'Edit filter',
    matching:
      'A message has to match every field you fill in. Within a field, any one item is enough. Separate items with commas.',
    fields: { from: 'From', to: 'To', subject: 'Subject', words: 'Contains' },
    hints: {
      from: 'Name, address or domain of the sender.',
      to: 'Includes people in copy.',
      subject: 'Whole words, ignoring accents and case.',
      words: 'In the subject or the text.',
    },
    invalidTerm: 'It needs a letter or a number, and up to 200 characters',
    hasAttachment: 'Has an attachment',
    destination: 'What to do',
    destinationHint: 'Messages archived, deleted or marked as read arrive without a notification.',
    keep: 'Keep in the inbox',
    folders: { archive: 'Archive', trash: 'Move to trash' },
    markRead: 'Mark as read',
    star: 'Star',
    noConditions: 'Fill in at least one field, with no invalid items.',
    noActions: 'Choose what to do with the message.',
    show: 'See what changes',
    matched: (matched, changed) => {
      if (matched === 0) return 'No message you already have matches this filter.';
      const found =
        matched === 1 ? '1 message matches' : `${matched.toLocaleString('en')} messages match`;
      return `${found}, and ${changed === 0 ? 'none' : changed.toLocaleString('en')} would change.`;
    },
    examples: 'Examples of what matches',
    applyNow: (total) =>
      total === 1
        ? 'Also change the one already here'
        : `Also change the ${total.toLocaleString('en')} already here`,
    save: 'Save filter',
    saved: 'Filter saved.',
    applied: 'Filter saved and applied to the messages already here',
    partlyApplied: 'Filter saved, but only some of the messages already here changed',
    removed: 'Filter removed',
    edit: (filter) => `Edit the filter ${filter}`,
    remove: (filter) => `Remove the filter ${filter}`,
  },
  blocking: {
    heading: 'Blocked senders',
    explanation:
      'What they send goes straight to spam, even with the spam filter off. The sender is not told.',
    sender: 'Address or domain',
    hint: 'A domain, such as example.com, blocks all of its addresses and subdomains.',
    invalid: 'Enter an address or a domain, such as example.com.',
    action: 'Block',
    blockSender: 'Block sender',
    unblock: (sender) => `Unblock ${sender}`,
    done: (sender) => `${sender} blocked. New messages will go to spam.`,
    undone: (sender) => `${sender} unblocked`,
  },
  spamSettings: {
    title: 'Spam filter',
    description:
      'Every message moved to spam says why. This filter never rejects or deletes anything.',
    learning:
      'It learns from "Mark as spam", "Not spam" and what you archive. What it learns applies only to the mailbox and never leaves this installation.',
    shared: 'The level applies to everyone with access to the mailbox.',
    level: (mailbox) => `Level for ${mailbox}`,
    levels: { off: 'Off', low: 'Low', normal: 'Normal', high: 'High' },
    hints: {
      off: 'Nothing is moved to spam automatically.',
      low: 'Only with many signs, or from a sender you already marked.',
      normal: 'With strong signs or several weak ones.',
      high: 'With few signs. Check the spam folder now and then.',
    },
    saved: (mailbox) => `Level for ${mailbox} saved.`,
  },
  retention: {
    title: 'Automatic cleanup',
    description:
      'Choose how long each mailbox keeps what is in the trash and spam. The period starts when the message enters the folder. Deleted messages only come back from a backup.',
    shared: 'The period applies to everyone with access to the mailbox.',
    folders: { trash: 'Delete what is in the trash', spam: 'Delete what is in spam' },
    never: 'Never',
    days: (total) => `After ${total.toString()} days`,
    confirmTitle: (count) =>
      count === 1 ? 'Delete 1 message?' : `Delete ${count.toLocaleString('en')} messages?`,
    confirmMessage: {
      trash: (count, mailbox, days) =>
        `${count === 1 ? 'It has' : 'They have'} been in the trash of ${mailbox} for more than ${days.toString()} days. The cleanup starts in a few minutes and cannot be undone.`,
      spam: (count, mailbox, days) =>
        `${count === 1 ? 'It has' : 'They have'} been in the spam of ${mailbox} for more than ${days.toString()} days. The cleanup starts in a few minutes and cannot be undone.`,
    },
    confirm: 'Delete',
    saved: (mailbox) => `Period for ${mailbox} saved.`,
  },
  importMail: {
    title: 'Import messages',
    description:
      'Bring messages from another service into a mailbox, as .mbox or .eml files. Repeating the same file does not duplicate anything.',
    takeout:
      'From Gmail: request only "Mail" in Google Takeout, extract the compressed file it gives you and choose the .mbox here. Folders, unread and starred messages are kept.',
    mailbox: 'Destination mailbox',
    folder: 'Folder',
    folderHint: 'Only for messages that do not say which folder they came from.',
    folders: { archive: 'Archive', inbox: 'Inbox' },
    files: 'Files',
    prompt: 'Drop files here or click to choose',
    remove: (file) => `Remove ${file}`,
    removed: (file) => `${file} removed`,
    added: (total) => (total === 1 ? '1 file added' : `${total.toLocaleString('en')} files added`),
    start: 'Import',
    stop: 'Stop',
    progressLabel: 'How much of the file has been read',
    keepOpen: 'You can use other Andoriko pages, but do not close or reload this tab.',
    status: {
      running: (mailbox) => `Importing into ${mailbox}`,
      done: (mailbox) => `Import into ${mailbox} finished`,
      stopped: (mailbox) => `The import into ${mailbox} stopped`,
    },
    reasons: {
      cancelled: 'Choose the same file to continue where it stopped.',
      connection:
        'The server did not respond. Check your connection and choose the same file to continue where it stopped.',
      compressed: 'The file is compressed. Extract the .zip or .tgz and choose the .mbox inside.',
      access: 'The mailbox did not accept the messages. Check that you still have access to it.',
      file: 'The file could not be read. Check that it still exists and choose it again.',
    },
    imported: (total) =>
      total === 1 ? '1 message imported' : `${total.toLocaleString('en')} messages imported`,
    duplicate: (total) => `${total.toLocaleString('en')} were already in the mailbox`,
    skipped: (total) => `${total.toLocaleString('en')} were already read in the previous attempt`,
    draft: (total) => `${total.toLocaleString('en')} drafts were left out`,
    problems: (total) => `${total.toLocaleString('en')} could not be imported`,
    problemsHeading: 'See the ones left out',
    problem: {
      too_large: (position, file) => `Message ${position.toString()} of ${file}: over 35 MB`,
      unreadable: (position, file) =>
        `Message ${position.toString()} of ${file}: not a valid email`,
    },
  },
  exportMail: {
    title: 'Export messages',
    description:
      'Download a whole mailbox as an .mbox file, which Thunderbird, Apple Mail and other programs can open. It has received and sent messages with their attachments, including spam and trash.',
    limits: 'Drafts, scheduled messages and Bcc recipients are not included.',
    download: 'Export',
    downloadOne: (mailbox) => `Export the mailbox ${mailbox}`,
  },
  signatures: {
    title: 'Signatures',
    description:
      'Goes at the end of what you write, based on the sender mailbox. In a shared mailbox, each person has their own.',
    save: 'Save',
    saved: 'Signature saved.',
    tooLong: 'The signature is too long. Shorten the text.',
  },
  appearance: {
    title: 'Appearance and language',
    theme: 'Theme',
    light: 'Light',
    system: 'System',
    dark: 'Dark',
    language: 'Language',
    languageFailed:
      'This language could not be loaded right now. It will be used the next time you open Andoriko.',
    keyboard: 'Keyboard',
    shortcuts: 'Single-key shortcuts',
    shortcutsHint:
      'For example, E archives and / searches. Press ? to see them all. Ctrl+K still works with this option off.',
  },
  sharedFile: {
    title: 'File sent by email',
    loading: 'Opening the link',
    details: (size, date) =>
      `${size}. Available until ${date}. Only download it if you know who sent it.`,
    download: 'Download file',
    invalidHeading: 'Expired or incomplete link',
    invalidDescription: 'Check that the whole address was copied, or ask the sender for a new one.',
    failedHeading: 'Could not open the link',
    failedDescription: 'Check your connection and try again.',
  },
  notFound: {
    title: 'Page not found',
    description: 'The address may have changed or be incomplete.',
  },
};
