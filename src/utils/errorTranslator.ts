import { AppLanguage } from './language';

/**
 * Exact EN -> HI dictionary for static validation, form, billing, OCR, GST & auth errors.
 */
const EXACT_ERROR_TRANSLATIONS_HI: Record<string, string> = {
  // Mobile & phone validation
  'Please enter a 10-digit mobile number.': 'कृपया 10 अंकों का मोबाइल नंबर दर्ज करें।',
  'Please enter a valid 10-digit mobile number.': 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।',
  'Please enter a valid 10-digit mobile number for the customer.': 'कृपया ग्राहक के लिए सही 10 अंकों का मोबाइल नंबर दर्ज करें।',
  'Mobile number must contain digits only (no letters).': 'मोबाइल नंबर में केवल अंक (0–9) होने चाहिए, अक्षर नहीं।',
  '10-digit Indian mobile number must start with 6, 7, 8, or 9.': '10 अंकों का भारतीय मोबाइल नंबर 6, 7, 8 या 9 से शुरू होना चाहिए।',

  // Customer / Lead required fields
  'Please enter Customer / Contact Person Name.': 'कृपया ग्राहक / संपर्क व्यक्ति का नाम दर्ज करें।',
  'Please enter Contact Person Name.': 'कृपया संपर्क व्यक्ति का नाम दर्ज करें।',
  'Please enter Customer Name.': 'कृपया ग्राहक का नाम दर्ज करें।',
  'Please enter customer name.': 'कृपया ग्राहक का नाम दर्ज करें।',
  'Customer name cannot be empty.': 'ग्राहक का नाम खाली नहीं हो सकता।',
  'Please enter the customer / buyer name.': 'कृपया ग्राहक / खरीदार का नाम दर्ज करें।',
  'Please enter customer name & mobile (or select a client/quote) in Step 1 first.': 'कृपया पहले चरण 1 में ग्राहक का नाम और मोबाइल दर्ज करें (या ग्राहक/कोटेशन चुनें)।',
  'Please enter Contact Person Name and Mobile Number (or select a client/quotation) first.': 'कृपया पहले संपर्क व्यक्ति का नाम और मोबाइल नंबर दर्ज करें (या ग्राहक/कोटेशन चुनें)।',
  'Please complete buyer details in Step 1 first.': 'कृपया पहले चरण 1 में खरीदार का विवरण पूरा करें।',

  // Duplicate customer guidance
  'This mobile number already belongs to another customer. Use the existing customer or click "Save Separate Record Anyway".':
    'यह मोबाइल नंबर पहले से किसी अन्य ग्राहक का है। मौजूदा ग्राहक चुनें या "अलग रिकॉर्ड के रूप में सहेजें" पर क्लिक करें।',
  'This mobile number already belongs to another customer. Use the existing customer or click "Save Separate Record Anyway" in Step 1.':
    'यह मोबाइल नंबर पहले से किसी अन्य ग्राहक का है। चरण 1 में मौजूदा ग्राहक चुनें या "अलग रिकॉर्ड के रूप में सहेजें" पर क्लिक करें।',
  'This mobile number already belongs to another customer. Open the existing customer or click "Save Separate Record Anyway" below.':
    'यह मोबाइल नंबर पहले से किसी अन्य ग्राहक का है। मौजूदा ग्राहक खोलें या नीचे "अलग रिकॉर्ड के रूप में सहेजें" पर क्लिक करें।',
  'Another customer already uses this mobile number. Select them or click "Save Separate Record Anyway" below.':
    'एक अन्य ग्राहक पहले से यह मोबाइल नंबर उपयोग कर रहा है। उन्हें चुनें या नीचे "अलग रिकॉर्ड के रूप में सहेजें" पर क्लिक करें।',
  'Another customer already uses this mobile number. Confirm below if they intentionally share the same phone.':
    'एक अन्य ग्राहक पहले से यह मोबाइल नंबर उपयोग कर रहा है। यदि दोनों एक ही फोन नंबर साझा करते हैं तो नीचे पुष्टि करें।',

  // Quotation Builder steps & CAD form
  'Please select or register a customer in Step 1 before saving the quotation.': 'कृपया कोटेशन सहेजने से पहले चरण 1 में ग्राहक चुनें या पंजीकृत करें।',
  'Please add at least one window or door configuration in Step 2 before saving the quotation.': 'कृपया कोटेशन सहेजने से पहले चरण 2 में कम से कम एक खिड़की या दरवाज़ा जोड़ें।',
  'Please select a customer in Step 1 first before generating print preview.': 'कृपया प्रिंट प्रीव्यू देखने से पहले चरण 1 में ग्राहक चुनें।',
  'Please add at least one window or door configuration before generating print preview.': 'कृपया प्रिंट प्रीव्यू देखने से पहले कम से कम एक खिड़की या दरवाज़ा जोड़ें।',
  'Please select or register a customer in Step 1 first before proceeding to Step 2.': 'कृपया चरण 2 पर जाने से पहले चरण 1 में ग्राहक चुनें या पंजीकृत करें।',
  'Please select or register a customer in Step 1 first.': 'कृपया पहले चरण 1 में ग्राहक चुनें या पंजीकृत करें।',
  'Please add at least one window or door configuration in Step 2 before proceeding to Step 3.': 'कृपया चरण 3 पर जाने से पहले चरण 2 में कम से कम एक खिड़की या दरवाज़ा जोड़ें।',
  'Please add at least one window or door configuration in the studio above to proceed to Step 3.': 'कृपया चरण 3 पर जाने से पहले ऊपर स्टूडियो में कम से कम एक खिड़की या दरवाज़ा जोड़ें।',
  'Please add at least one window or door to the quotation before creating a GST invoice.': 'कृपया GST चालान बनाने से पहले कोटेशन में कम से कम एक खिड़की या दरवाज़ा जोड़ें।',
  'Width, Height, and Quantity must be positive numbers greater than 0.': 'चौड़ाई, ऊँचाई और मात्रा (Quantity) 0 से अधिक होनी चाहिए।',

  // Invoice Wizard & GST rules
  'Please add at least one line item before creating the invoice.': 'कृपया चालान बनाने से पहले कम से कम एक आइटम जोड़ें।',
  'Please add at least one line item in Step 2 first.': 'कृपया पहले चरण 2 में कम से कम एक आइटम जोड़ें।',
  'Please add at least one line item before proceeding to Step 3.': 'कृपया चरण 3 पर जाने से पहले कम से कम एक आइटम जोड़ें।',
  'This issued invoice is locked by CA Audit Policy.': 'यह जारी चालान CA ऑडिट नीति द्वारा लॉक है।',
  'Vehicle No. is required for invoices above ₹50,000 (GST E-Way Bill rules).': '₹50,000 से अधिक के चालान के लिए वाहन नंबर अनिवार्य है (GST ई-वे बिल नियम)।',
  'E-Way Bill No. is required for invoices above ₹50,000 (CGST Rule 138).': '₹50,000 से अधिक के चालान के लिए ई-वे बिल नंबर अनिवार्य है (CGST नियम 138)।',
  'E-Way Bill No. must be an exact 12-digit number (e.g. 181000012345).': 'ई-वे बिल नंबर ठीक 12 अंकों का होना चाहिए (उदा. 181000012345)।',
  'Strict E-Invoicing Policy is active: Enter the 64-character IRP IRN before finalizing this B2B/SEZ/Export Tax Invoice (or save as Draft).':
    'सख्त ई-इनवॉइस नीति सक्रिय है: इस B2B/SEZ/निर्यात टैक्स चालान को अंतिम रूप देने से पहले 64-अक्षर का IRP IRN दर्ज करें (या ड्राफ्ट में सहेजें)।',

  // OCR / Photo Scanner
  'You appear to be offline. Connect to the internet to scan photos with AI, or tap Add Row below to enter items manually.':
    'आप अभी ऑफ़लाइन हैं। AI से फोटो स्कैन करने के लिए इंटरनेट से जुड़ें, या नीचे Add Row पर टैप करके आइटम स्वयं दर्ज करें।',
  'AI photo scanning is currently unavailable on this setup. Please tap Add Row below to enter items manually.':
    'इस सेटअप पर AI फोटो स्कैनिंग अभी उपलब्ध नहीं है। कृपया आइटम दर्ज करने के लिए नीचे Add Row पर टैप करें।',
  'Please sign in to your account to scan photos, or tap Add Row below to enter items manually.':
    'फोटो स्कैन करने के लिए कृपया अपने खाते में लॉग इन करें, या नीचे Add Row पर टैप करके आइटम स्वयं दर्ज करें।',
  'Could not connect to the photo scanning service right now. Please check your internet connection and try again, or tap Add Row below to enter items manually.':
    'अभी फोटो स्कैनिंग सेवा से संपर्क नहीं हो सका। कृपया अपना इंटरनेट कनेक्शन जांचें और दोबारा प्रयास करें, या नीचे Add Row पर टैप करके आइटम स्वयं दर्ज करें।',
  'Too many scans in a short time. Please wait a minute and try again, or tap Add Row below.':
    'बहुत कम समय में कई स्कैन किए गए हैं। कृपया एक मिनट रुककर दोबारा प्रयास करें, या नीचे Add Row पर टैप करें।',
  'No structured rows were recognized. You can add rows manually below or try a clearer photo.':
    'फोटो से कोई स्पष्ट पंक्ति नहीं मिली। आप नीचे स्वयं पंक्तियाँ जोड़ सकते हैं या साफ फोटो दोबारा स्कैन कर सकते हैं।',
  'Could not extract items from image.': 'फोटो से आइटम पढ़ा नहीं जा सका। कृपया साफ फोटो अपलोड करें।',
  'Could not process this photo. Please try a smaller image.': 'यह फोटो प्रोसेस नहीं हो सका। कृपया थोड़ी छोटी छवि चुनें।',

  // Auth, Team, Portal, Vault, Payments & Backup
  'Please enter both email and password.': 'कृपया ईमेल और पासवर्ड दोनों दर्ज करें।',
  'Invalid login credentials': 'गलत ईमेल या पासवर्ड। कृपया दोबारा प्रयास करें।',
  'Invalid login credentials.': 'गलत ईमेल या पासवर्ड। कृपया दोबारा प्रयास करें।',
  'Email not confirmed': 'आपका ईमेल अभी सत्यापित नहीं हुआ है। कृपया अपना इनबॉक्स जांचें और सत्यापन लिंक पर क्लिक करें।',
  'Email not confirmed.': 'आपका ईमेल अभी सत्यापित नहीं हुआ है। कृपया अपना इनबॉक्स जांचें और सत्यापन लिंक पर क्लिक करें।',
  'User already registered': 'इस ईमेल से पहले से एक खाता पंजीकृत है।',
  'User already registered.': 'इस ईमेल से पहले से एक खाता पंजीकृत है।',
  'No account found with this email. Please create an account first.': 'इस ईमेल से कोई खाता नहीं मिला। कृपया पहले नया खाता बनाएँ।',
  'Incorrect password. Please try again.': 'गलत पासवर्ड। कृपया दोबारा प्रयास करें।',
  'Please fill in your full name, shop name, and email.': 'कृपया अपना पूरा नाम, दुकान का नाम और ईमेल भरें।',
  'Password must be at least 6 characters long.': 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।',
  'Password should be at least 6 characters.': 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।',
  'Passwords do not match.': 'दोनों पासवर्ड मेल नहीं खा रहे हैं।',
  'Could not update password. Please request a fresh reset link.': 'पासवर्ड अपडेट नहीं हो सका। कृपया नया रीसेट लिंक मँगवाएँ।',
  'An account with this email already exists.': 'इस ईमेल से पहले से एक खाता मौजूद है।',
  'Email rate limit exceeded': 'बहुत बार ईमेल अनुरोध किया गया है। कृपया कुछ समय बाद दोबारा प्रयास करें।',
  'Too many requests': 'बहुत अधिक प्रयास किए गए हैं। कृपया एक मिनट बाद दोबारा प्रयास करें।',
  'Please enter your registered email address.': 'कृपया अपना पंजीकृत ईमेल पता दर्ज करें।',
  'Password reset via email is unavailable while working in offline mode.': 'ऑफ़लाइन मोड में ईमेल द्वारा पासवर्ड रीसेट उपलब्ध नहीं है।',
  'Please enter your email address first.': 'कृपया पहले अपना ईमेल पता दर्ज करें।',
  'Email verification is unavailable while working in offline mode.': 'ऑफ़लाइन मोड में ईमेल सत्यापन उपलब्ध नहीं है।',
  'Could not resend verification email.': 'सत्यापन ईमेल दोबारा नहीं भेजा जा सका।',
  'Please enter a valid payment amount greater than 0.': 'कृपया 0 से अधिक सही भुगतान राशि दर्ज करें।',
  'Please enter payment amount greater than 0.': 'कृपया 0 से अधिक भुगतान राशि दर्ज करें।',
  'Could not confirm approval.': 'स्वीकृति की पुष्टि नहीं हो सकी। कृपया दोबारा प्रयास करें।',
  'Could not restore backup file.': 'बैकअप फ़ाइल को रीस्टोर नहीं किया जा सका।',
  'Invalid backup file format (expected JSON object).': 'बैकअप फ़ाइल का प्रारूप अमान्य है (JSON फ़ाइल अपेक्षित थी)।',
  'Backup JSON did not contain recognizable app collections.': 'इस बैकअप फ़ाइल में ऐप का वैध डेटा नहीं मिला।',
  'The selected file is not a valid backup file.': 'चुनी गई फ़ाइल एक मान्य बैकअप फ़ाइल नहीं है।',
  'Please sign in while online to view stored GST integration status.': 'GST इंटीग्रेशन स्थिति देखने के लिए कृपया ऑनलाइन रहते हुए लॉग इन करें।',
  'Please sign in while online to save GST integration credentials.': 'GST क्रेडेंशियल सहेजने के लिए कृपया ऑनलाइन रहते हुए लॉग इन करें।',
  'Please sign in while online to manage GST integration credentials.': 'GST क्रेडेंशियल प्रबंधित करने के लिए कृपया ऑनलाइन रहते हुए लॉग इन करें।',
  'Failed updating server vault.': 'क्रेडेंशियल सुरक्षित रूप से सहेजे नहीं जा सके।',
  'Failed clearing credentials.': 'क्रेडेंशियल हटाए नहीं जा सके।',
  'Please sign in while online to send automated WhatsApp updates.': 'स्वचालित WhatsApp अपडेट भेजने के लिए कृपया ऑनलाइन रहते हुए लॉग इन करें।',
  'WhatsApp service did not confirm delivery. Please try Share PDF directly.': 'WhatsApp सेवा ने डिलीवरी की पुष्टि नहीं की। कृपया सीधे Share PDF का उपयोग करें।',
  'Could not add team member.': 'टीम सदस्य को जोड़ा नहीं जा सका।',
  'Cloud authentication is required for team invitations.': 'टीम आमंत्रण के लिए क्लाउड लॉग इन आवश्यक है।',
  'User must register an account with this email first before being added to your workspace.':
    'कार्यक्षेत्र में जोड़ने से पहले उपयोगकर्ता को इस ईमेल से खाता बनाना होगा।',
  'Could not add team member right now. Please check permissions and try again.':
    'अभी टीम सदस्य नहीं जोड़ा जा सका। कृपया अनुमतियाँ जांचें और दोबारा प्रयास करें।',
  'Could not add team member right now. Please check your internet connection.':
    'अभी टीम सदस्य नहीं जोड़ा जा सका। कृपया अपना इंटरनेट कनेक्शन जांचें।',
  'Cloud portal connection unavailable.': 'क्लाउड पोर्टल कनेक्शन अभी उपलब्ध नहीं है।',
  'Could not confirm quotation approval right now. Please try again.':
    'अभी कोटेशन स्वीकृति की पुष्टि नहीं हो सकी। कृपया दोबारा प्रयास करें।',
  'Could not connect to approve quotation. Please check your internet connection and try again.':
    'कोटेशन स्वीकृत करने के लिए कनेक्ट नहीं हो सका। कृपया अपना इंटरनेट कनेक्शन जांचें और दोबारा प्रयास करें।',
  'Could not upload site photos right now. Please try again.':
    'अभी साइट फोटो अपलोड नहीं हो सके। कृपया दोबारा प्रयास करें।',
  'Could not connect to save site photos. Please check your internet connection and try again.':
    'साइट फोटो सहेजने के लिए कनेक्ट नहीं हो सका। कृपया अपना इंटरनेट कनेक्शन जांचें और दोबारा प्रयास करें।',
};

/**
 * Translates an error message to Hindi when `targetLang === 'hi'`.
 * Handles both exact strings and dynamic parameterized messages (preserving Ref IDs, digits, names)
 * without producing mixed Hinglish partial replacements.
 */
export function translateErrorMessage(message: string, targetLang: AppLanguage): string {
  const raw = String(message || '').trim();
  if (!raw || targetLang !== 'hi') return message;

  const exact = EXACT_ERROR_TRANSLATIONS_HI[raw];
  if (exact) return exact;

  // Case-insensitive common Supabase Auth error fallbacks
  if (/^invalid login credentials\.?$/i.test(raw)) {
    return 'गलत ईमेल या पासवर्ड। कृपया दोबारा प्रयास करें।';
  }
  if (/^email not confirmed\.?$/i.test(raw)) {
    return 'आपका ईमेल अभी सत्यापित नहीं हुआ है। कृपया अपना इनबॉक्स जांचें और सत्यापन लिंक पर क्लिक करें।';
  }

  // 1. Mobile digit count: "Enter a valid 10-digit mobile number (7/10 digits)."
  const mobileCountMatch = raw.match(/Enter a valid 10-digit mobile number \((\d+)\/10 digits\)\./i);
  if (mobileCountMatch) {
    return `सही 10 अंकों का मोबाइल नंबर दर्ज करें (${mobileCountMatch[1]}/10 अंक)।`;
  }

  // 2. OCR connectivity error with Ref ID
  const ocrConnRefMatch = raw.match(
    /^Could not connect to the photo scanning service right now \(Ref:\s*([^)]+)\)\./i
  );
  if (ocrConnRefMatch) {
    return `अभी फोटो स्कैनिंग सेवा से संपर्क नहीं हो सका (संदर्भ: ${ocrConnRefMatch[1]})। कृपया अपना इंटरनेट कनेक्शन जांचें और दोबारा प्रयास करें, या नीचे Add Row पर टैप करके आइटम स्वयं दर्ज करें।`;
  }

  // 3. OCR extraction error with Ref ID
  const ocrReadRefMatch = raw.match(
    /^Could not (?:read|recognize) items from this photo(?: right now)? \(Ref:\s*([^)]+)\)\./i
  );
  if (ocrReadRefMatch) {
    return `इस फोटो से आइटम पढ़े नहीं जा सके (संदर्भ: ${ocrReadRefMatch[1]})। कृपया साफ फोटो के साथ दोबारा प्रयास करें, या नीचे Add Row पर टैप करके आइटम स्वयं दर्ज करें।`;
  }

  // 4. WhatsApp dispatch connectivity error with Ref ID
  const waRefMatch = raw.match(
    /^Could not connect to automated WhatsApp service \(Ref:\s*([^)]+)\)\./i
  );
  if (waRefMatch) {
    return `स्वचालित WhatsApp सेवा से संपर्क नहीं हो सका (संदर्भ: ${waRefMatch[1]})। अपना इंटरनेट जांचें या सीधे Share PDF का उपयोग करें।`;
  }

  // 5. GST Vault status/save/clear with Ref ID
  const vaultRefMatch = raw.match(
    /^(Unable to load|Could not save|Could not clear) GST integration (?:status|credentials) right now \(Ref:\s*([^)]+)\)\./i
  );
  if (vaultRefMatch) {
    return `अभी GST इंटीग्रेशन जानकारी प्रोसेस नहीं हो सकी (संदर्भ: ${vaultRefMatch[2]})। कृपया अपना इंटरनेट कनेक्शन और विवरण जांचें।`;
  }

  // 6. Duplicate GSTIN message
  const dupGstinMatch = raw.match(
    /^GSTIN\s+([A-Z0-9]+)\s+is already registered to\s+"([^"]+)"(?:\s+\(([^)]+)\))?\.(.*)$/i
  );
  if (dupGstinMatch) {
    const [, gstin, custName, compName] = dupGstinMatch;
    const compText = compName ? ` (${compName})` : '';
    return `GSTIN ${gstin} पहले से "${custName}"${compText} के नाम पर पंजीकृत है। डुप्लिकेट बनाने के बजाय मौजूदा ग्राहक चुनें।`;
  }

  // 7. Duplicate Name + Mobile message
  const dupNameMobileMatch = raw.match(
    /^"([^"]+)"\s+with mobile\s+(\d{10})\s+already exists in your customer records\.(.*)$/i
  );
  if (dupNameMobileMatch) {
    const [, custName, digits] = dupNameMobileMatch;
    return `मोबाइल नंबर ${digits} के साथ "${custName}" पहले से आपके ग्राहक रिकॉर्ड में मौजूद है। डुप्लिकेट के बजाय मौजूदा ग्राहक चुनें।`;
  }

  // 8. Shared Mobile soft warning
  const dupMobileMatch = raw.match(
    /^Mobile\s+(\d{10})\s+is already linked to\s+"([^"]+)"(?:\s+\(([^)]+)\))?\./i
  );
  if (dupMobileMatch) {
    const [, digits, custName, compName] = dupMobileMatch;
    const compText = compName ? ` (${compName})` : '';
    return `मोबाइल नंबर ${digits} पहले से "${custName}"${compText} से जुड़ा है। एक ही नंबर पर दूसरा रिकॉर्ड बनाने से कोटेशन और बकाया राशि आपस में मिल सकती है।`;
  }

  // 9. Advance payment exceeds invoice total
  const advanceMatch = raw.match(
    /^Advance payment received \(([^)]+)\) cannot exceed the total invoice amount \(([^)]+)\)\./i
  );
  if (advanceMatch) {
    return `प्राप्त अग्रिम भुगतान (${advanceMatch[1]}) कुल चालान राशि (${advanceMatch[2]}) से अधिक नहीं हो सकता।`;
  }

  // 10. Max quote site photos
  const maxPhotosMatch = raw.match(/^Maximum (\d+) site-reference photos allowed per quotation\./i);
  if (maxPhotosMatch) {
    return `प्रत्येक कोटेशन में अधिकतम ${maxPhotosMatch[1]} साइट फोटो ही जोड़े जा सकते हैं।`;
  }

  // Keep any unrecognized message intact cleanly instead of partial Hinglish word swaps
  return raw;
}
