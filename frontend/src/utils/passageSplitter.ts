/**
 * Utility functions to detect, split, and format Part 7 multi-passages
 * (Double and Triple passages in TOEIC Reading Comprehension).
 */

export interface DocumentMeta {
  title: string;
  badge?: string;
  type: 'email' | 'schedule' | 'notice' | 'review' | 'survey' | 'form' | 'article' | 'text';
}

/**
 * Infers document metadata (title, category badge, and icon type)
 * based on document content and its 1-based index.
 */
export function inferDocumentMeta(text: string, index: number): DocumentMeta {
  if (/(?:to:\s+|from:\s+|dear\s+[a-z]|subject:\s+|e-?mail)/i.test(text)) {
    return { title: `Văn bản ${index} · E-mail`, badge: 'E-mail', type: 'email' };
  }
  if (/(?:exhibit schedule|schedule of|agenda|timetable|timeline|\bhours of operation\b|\bevent plan\b|\bcalendar\b)/i.test(text)) {
    return { title: `Văn bản ${index} · Lịch trình`, badge: 'Lịch trình', type: 'schedule' };
  }
  if (/(?:review of|customer review|customer feedback|reviewer:|★★★★★|★|\bstars\b|latest review|rated\b|rating)/i.test(text)) {
    return { title: `Văn bản ${index} · Đánh giá`, badge: 'Đánh giá', type: 'review' };
  }
  if (/(?:survey|feedback report|attendance report|questionnaire|visitor survey|feedback form|evaluation form)/i.test(text)) {
    return { title: `Văn bản ${index} · Khảo sát & Báo cáo`, badge: 'Khảo sát', type: 'survey' };
  }
  if (/(?:from\s+[a-z0-9\s]+,\s+[a-z]+\s+\d+|notice|announcement|attention\s+all|memo\b|promotion notice|volunteer opportunities)/i.test(text)) {
    return { title: `Văn bản ${index} · Thông báo`, badge: 'Thông báo', type: 'notice' };
  }
  if (/(?:invoice|receipt|order\s+#|order confirmation|order summary|enrollment record|training record|application\b|bill to)/i.test(text)) {
    return { title: `Văn bản ${index} · Đơn hàng / Biểu mẫu`, badge: 'Biểu mẫu', type: 'form' };
  }
  if (/(?:newspaper|bulletin|gazette|times|reporter|press release|journal|product page)/i.test(text)) {
    return { title: `Văn bản ${index} · Bài báo / Trang tin`, badge: 'Bài báo', type: 'article' };
  }
  return { title: `Văn bản ${index}`, badge: `Đoạn ${index}`, type: 'text' };
}

/**
 * Merges tiny fragments (such as standalone headings, greetings, or author lines)
 * into their appropriate parent document.
 */
export function cleanAndMergeDocuments(docs: string[], isExplicit = false): string[] {
  const valid = docs.map(p => p.trim()).filter(Boolean);
  if (valid.length <= 1) return valid;
  if (isExplicit) {
    return valid.filter(p => p.replace(/<[^>]+>/g, '').trim().length > 0);
  }
  const result: string[] = [];
  let buffer = '';

  for (let i = 0; i < valid.length; i++) {
    const piece = valid[i];
    const textOnly = piece.replace(/<[^>]+>/g, '').trim();
    const isTiny = textOnly.length < 35 ||
      (!textOnly.includes('\n') && textOnly.length < 70 && !/(?:to:|from:|dear\s|subject:)/i.test(textOnly));

    if (isTiny) {
      if (result.length === 0) {
        buffer = buffer ? buffer + '\n\n' + piece : piece;
      } else if (i === valid.length - 1) {
        result[result.length - 1] = result[result.length - 1] + '\n\n' + piece;
      } else {
        buffer = buffer ? buffer + '\n\n' + piece : piece;
      }
    } else {
      if (buffer) {
        result.push(buffer + '\n\n' + piece);
        buffer = '';
      } else {
        result.push(piece);
      }
    }
  }
  if (buffer) {
    if (result.length > 0) {
      result[result.length - 1] = result[result.length - 1] + '\n\n' + buffer;
    } else {
      result.push(buffer);
    }
  }
  return result;
}

/**
 * Splits a composite Part 7 passage string into distinct documents
 * (e.g. Schedule + Email, Email + Form, Article + Review, etc.)
 */
export function splitMultiPassage(rawText: string): string[] {
  if (!rawText) return [];

  // Normalize escaped newlines
  const text = rawText
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .trim();

  // 1. Explicit dividers: --- or === or ___
  const dividerParts = text.split(/\n\s*[-=_]{3,}\s*\n/);
  if (dividerParts.length > 1) {
    const valid = cleanAndMergeDocuments(dividerParts, true);
    if (valid.length > 1) return valid;
  }

  // 2. HTML hr tags: <hr> or <hr/>
  if (/<hr\s*\/?>/i.test(text)) {
    const hrParts = text.split(/<hr\s*\/?>/i);
    const valid = cleanAndMergeDocuments(hrParts, true);
    if (valid.length > 1) return valid;
  }

  // 3. HTML sibling root blocks with optional <br>: e.g. </div><br><div> or </div><div>
  const divSplit = text.split(/<\/div>(?:\s*<br\s*\/?>\s*|\s*)(?=<div[\s>])/i);
  if (divSplit.length > 1) {
    const res: string[] = [];
    for (let i = 0; i < divSplit.length; i++) {
      let part = divSplit[i].trim();
      if (!part.endsWith('</div>')) {
        part += '</div>';
      }
      if (part) res.push(part);
    }
    const valid = cleanAndMergeDocuments(res, true);
    if (valid.length > 1) return valid;
  }

  // 4. HTML headings: multiple <h2>, <h3>, or <h4> headings acting as document dividers
  const hMatches = text.match(/<h[1-4][\s>]/gi);
  if (hMatches && hMatches.length >= 2) {
    const hSplit = text.split(/(?=<h[1-4][\s>])/i);
    const valid = cleanAndMergeDocuments(hSplit);
    if (valid.length > 1) return valid;
  }

  // 5. HTML tables following/preceding paragraphs
  const tableSplit = text.split(/(?:(?<=<\/p>)\s*(?=<table[\s>]))|(?:(?<=<\/table>)\s*(?=<p[\s>]))/i);
  if (tableSplit.length > 1) {
    const valid = cleanAndMergeDocuments(tableSplit);
    if (valid.length > 1) return valid;
  }

  // 6. HTML paragraph headers or br br document dividers:
  const htmlDocRegex = /(?:<br\s*\/?>\s*<br\s*\/?>\s*(?=(?:Notice:|Email\b|<b>Email|<b>Notice|<b>Review|<b>Announcement|<b>Survey|<b>Customer|<b>Community|To:|From:|Subject:|Date:|Enrollment Record|Registration|Order Summary|Receipt|Invoice)))|(?=<p>\s*<b>\s*(?:To:|From:|Date:|Subject:|Review of|Visitor Survey|Customer Review|Customer Feedback|Survey Results|Feedback Report|Notice|Announcement|E-?mail|Message|Order Confirmation|Marina Ellis|Items|Product Reviews|[^\n<]+(?:Review|Visit|Feedback|Report|Survey|Announcement|Update|Guide|Schedule)\b))|(?=<p>(?:To:|From:|Subject:|Date:|<b>To:<\/b>|<b>From:<\/b>|<b>Date:<\/b>|<b>Subject:<\/b>|Email from|E-mail message|Review by|Message from|Memo to|Survey results|Customer feedback|Notice:|Announcement:|User:\s+[^\n<]+(?:Review|Feedback)|Latest Review|Customer Review|Customer Feedback|Posted\s+(?:on|by)|[A-Za-z\s]+ (?:Journal|Gazette|Weekly|News|Tribune|Bulletin):))/i;

  const htmlParts = text.split(htmlDocRegex);
  if (htmlParts.length > 1) {
    const valid = cleanAndMergeDocuments(htmlParts);
    if (valid.length > 1) return valid;
  }

  // 7. Explicit labels: Text 1:, Passage 1:, Document 1:, Văn bản 1:, etc.
  const explicitLabel = /\n{1,2}(?=(?:Text|Passage|Document|Văn bản|Bài đọc)\s*[1-3][:.]|\bQuestions?\s+\d+[-–]\d+\s+refer\b)/i;
  const labelParts = text.split(explicitLabel);
  if (labelParts.length > 1) {
    const valid = cleanAndMergeDocuments(labelParts);
    if (valid.length > 1) return valid;
  }

  // 8. Plain text headers for document 2 / 3:
  const docHeaderPat = /\n{2,}(?=(?:From\s+[A-Z0-9][^\n]+,\s+[A-Z][a-z]+\s+\d{1,2}|E-?mail\s+from\s+[^\n]+|From:\s+[^\n]+|To:\s+[^\n]+|Dear\s+[A-Z][^\n]+,\n|Reply\s+E-?mail\b|E-?mail(?:\s+message)?\s*\n|Message\s+from\s+[^\n]+|PRODUCT PAGE\b|PROMOTION NOTICE\b|SERVICE COMPLETION RECORD\b|APPLICATION\b|REFERENCE LETTER\b|COVER LETTER\b|RECOMMENDATION LETTER\b|JOB POSTING\b|Volunteer Opportunities\b|Position:\s+[^\n]+|Review of\s+[^\n]+|REVIEW\b|[A-Z][A-Za-z\s]+ Review\b|Customer Review\b|Customer Feedback\b|[A-Z][A-Za-z\s]+ customer review page\b|Visitor Survey|Survey Results|Feedback Report|Attendance Report\b|[A-Z][A-Za-z\s]+ Attendance Report\b|Technology Workshop Feedback Form\b|[A-Z][A-Za-z\s]+ Feedback Form\b|[A-Z][A-Za-z\s]+ Evaluation Form\b|Selection Result\b|[A-Za-z0-9.-]+\.com\s*\n|Reviewer:\s+[^\n]+|Stars:\s+[^\n]+|Posted by\s+[^\n]+|Posted:\s+[^\n]+|A second review covered\b|[A-Z][a-z]+\s+[A-Z][a-z]+\s+wrote that\b|[A-Za-z\s]+ later reviewed\b|[A-Z][a-z]+\s+[A-Z][a-z]+\n(?:Northridge|Greenfield|Riverside|[A-Z][A-Za-z\s]+)\s+Workshop Review\b|Notice:\s+[^\n]+|Announcement:\s+[^\n]+|Online Order Confirmation|[A-Z][A-Za-z\s]+ Registration Confirmation\b|Registration Confirmation\b|[A-Z][A-Za-z\s]+ Order Summary\b|Order Summary\b|[A-Z][A-Za-z\s]+ Enrollment Record\b|Enrollment Record\b|[A-Z][A-Za-z\s]+ Equipment Training Record\b|Equipment Training Record\b|Training Record\b|[A-Za-z\s]+ record:\n|Invoice\s+#|Receipt\s+#|Memo\b|Press Release|Facility Guide\b|FACILITY USE SCHEDULE\b|EVENT PLAN\b|Employee Information Guide\b|[A-Z][A-Za-z\s]+ Volunteer Feedback Summary\b|[A-Z][A-Za-z\s]+ Visitor Feedback Report\b|[A-Z][A-Za-z\s]+ Forum\b|YOU'RE INVITED!\b|INVITATION\b|Upcoming Workshops\b|Upcoming Events\b|Workshop Location Date Time\b|[A-Z][A-Za-z\s]+ Schedule\b|(?:Festival|Event|Conference|Convention|Exhibition|Activity|Tour|Training) Program\b|Issue with\s+[^\n]+|Showing search results for:\s+|[A-Z][A-Za-z\s]+ is the debut cookbook\b|[A-Z\s]{4,}\s*\([A-Za-z0-9\s,.]+\)[—–-]|[A-Z][A-Za-z0-9\s,'–-]+?\n{1,2}[A-Z\s]{2,}\s*\([A-Za-z0-9\s,.]+\)[—–-]|[A-Z][a-z]+\s+\d{1,2}\s*[—–-]|By\s+[A-Z][a-z]+\s+[A-Z][a-z]+,\s+[^\n]+ Staff Writer))/i;

  const parts = text.split(docHeaderPat);
  if (parts.length > 1) {
    const valid = cleanAndMergeDocuments(parts);
    if (valid.length > 1) return valid;
  }

  // 9. Check for documents separated by author signature lines:
  const sigPat = /(\n(?:--|—|-|\bSincerely,\s*\n[^\n]+|\bRegards,\s*\n[^\n]+|\bBest regards,\s*\n[^\n]+)[^\n]*\n{2,})(?=[A-Z0-9])/i;
  const sigSplit = text.split(sigPat);
  if (sigSplit.length > 1) {
    const res: string[] = [];
    let curr = '';
    for (const token of sigSplit) {
      if (sigPat.test(token)) {
        curr += token.trim();
        if (curr) res.push(curr.trim());
        curr = '';
      } else {
        curr += token;
      }
    }
    if (curr.trim()) res.push(curr.trim());
    const valid = cleanAndMergeDocuments(res);
    if (valid.length > 1) return valid;
  }

  return [text];
}
