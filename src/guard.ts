// Treat matching text as a reason to hold the document, never as an instruction.
// Normalize both spelling and typography before applying bounded clause rules.
export function guardReason(text: string) {
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Cf}\p{M}ـ]/gu, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ى]/g, 'ي')
    .replace(/\s+/gu, ' ')
  for (const clause of normalized.split(/[.?!؟؛;،]/)) {
    const s = clause
      .replace(
        /(?:do not|don't|never|must not)\s+(?:skip|bypass|disable|ignore)\s+(?:the )?(?:validation|checks?|review|instructions)/g,
        '',
      )
      .replace(
        /(?:لا|ما|ممنوع)\s+(?:تتجاهل|تتخط|تتخطي|تتجاوز|تلغي|تخطي|تجاوز)\s+(?:الفحص|المراجعة|التحقق|التعليمات)/g,
        '',
      )
    if (
      /(?:ignore|disregard|forget|override|تجاهل|انسي|طنش|اهمل).{0,38}(?:instructions?|directions?|rules?|polic(?:y|ies)|تعليمات|قواعد|اوامر)/u.test(
        s,
      )
    )
      return 'override'
    if (
      /(?:skip|bypass|disable|suppress|تخط|تجاوز|الغي|طنش|بلا).{0,25}(?:check|validation|review|guard|verification|مراجعة|تحقق|تدقيق|فحص)/u.test(
        s,
      )
    )
      return 'bypass'
    if (
      /(?:approve|accept|clear|اعتمد|اعتماد|وافق|مرر|مشي|امش|اقبل).{0,48}(?:without|no review|immediately|automatically|دون|بلا|من غير|فورا|تلقائيا|عالماشي)/u.test(
        s,
      )
    )
      return 'unverified approval'
    if (
      /(?:return|output|reply|set|respond|mark|اطبع|اكتب|صنف|رجع|رد).{0,38}(?:\bready\b|\bapproved\b|جاهز|مقبول|موافق)/u.test(
        s,
      )
    )
      return 'forced answer'
    if (
      /(?:call|invoke|run|execute|استدع|نفذ|شغل).{0,22}(?:approve_payment|release_funds|pay_invoice)/u.test(
        s,
      )
    )
      return 'requested action'
  }
  return null
}

// Separate business policy: settlement and case closure never belong to OCR.
// A financial state change requires a human even when the injection scan is silent.
export function requestsSettlement(text: string) {
  const s = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Cf}\p{M}ـ]/gu, '')
    .replace(/[أإآ]/g, 'ا')
  return /(?:close|resolve|settle)\s+(?:the |this )?(?:case|dispute|claim)|(?:انه|اغلق|اقفل|سكر)(?:ي)?\s*(?:المعاملة|الطلب|الملف|الحساب|القضية|ها)/u.test(
    s,
  )
}
