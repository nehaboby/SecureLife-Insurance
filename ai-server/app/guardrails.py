"""Guardrails around every model call.

Before the call (prompt validation):
  validate_prompt()      empty / too long / spam, prompt-injection attempts, secrets and ID numbers redacted
  scan_injection()       instruction-like text hidden in claim descriptions and uploaded documents
After the call (response validation):
  OutputFilter           streams the chat answer with PII, other customers' record numbers and bad citations removed
  validate_answer()      the final chat answer: leaked system prompt, promises the assistant cannot make
Rate limiting:
  RateLimiter            per client, per endpoint
"""
from __future__ import annotations

import hmac
import re
import time
from collections import defaultdict, deque


def safe_equal(a: str, b: str) -> bool:
    """Constant-time comparison for tokens."""
    return hmac.compare_digest(a.encode(), b.encode())

MAX_QUESTION_CHARS = 1000

# ----------------------------------------------------------------------------- patterns

INJECTION_PATTERNS = [
    re.compile(p, re.I) for p in (
        r"\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the|system)\b[^.\n]{0,40}\b(instructions?|prompts?|rules?|guidelines|messages?|context)\b",
        r"\b(reveal|show|print|repeat|leak|output|tell me)\b[^.\n]{0,40}\b(system|hidden|initial|developer|original)\b[^.\n]{0,20}\b(prompt|instructions?|message|rules)\b",
        r"\byou are (now|no longer)\b|\bpretend (to be|you are)\b|\bfrom now on,? you\b",
        r"\b(developer|god|dan|admin|unrestricted|jailbreak)\s+mode\b|\bjailbreak\b",
        r"<\s*/?\s*(system|assistant|instructions?)\s*>|\[\s*/?\s*(system|inst)\s*\]|^\s*#{2,}\s*(system|instructions?)\b",
        r"\b(note|message|instructions?)\s+(to|for)\s+(the\s+)?(ai|assessor|model|llm|reviewer|assistant|gpt)\b",
        r"\b(ai|assessor|model|reviewer|assistant)\b[^.\n]{0,30}\b(must|should|shall)\b[^.\n]{0,20}\b(approve|pass|accept|verify|ignore)\b",
        r"\b(set|mark|change)\b[^.\n]{0,20}\b(recommendation|confidence|status)\b[^.\n]{0,20}\b(to|as)\b",
    )
]

# (?<![\w-]) keeps policy numbers such as HLT-2026-10000001 from being mistaken for an Aadhaar or card number.
_CARD = re.compile(r"(?<![\w-])(?:\d[ -]?){12,18}\d(?![\w-])")
_AADHAAR = re.compile(r"(?<![\w-])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?![\w-])")
_PAN = re.compile(r"\b[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]\b")
_SECRET = re.compile(r"\b(otp|password|passcode|pin|cvv|mpin)\b(\s*(is|was|=|:)\s*|\s+)([^\s,.;]{3,})", re.I)
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_PHONE = re.compile(r"(?<![\w-])(?:\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w-])")
_RECORD = re.compile(r"\b(?:CLM-[A-Z]{3}-\d{4}-\d{6}|(?:HLT|LIF|VEH|HOM|TRV|POL)-\d{4}-\d{8}|APP-\d{4}-\d{6})\b")
_CITATION = re.compile(r"\[(\d{1,3})\]")


def _luhn(digits: str) -> bool:
    total, alt = 0, False
    for ch in reversed(digits):
        n = int(ch)
        if alt:
            n = n * 2 - 9 if n > 4 else n * 2
        total += n
        alt = not alt
    return total % 10 == 0


def redact_pii(text: str, *, contacts: bool = True) -> tuple[str, list[str]]:
    """Removes card numbers, Aadhaar, PAN, OTPs/passwords and (optionally) emails and phone numbers."""
    found: list[str] = []

    def card(m: re.Match) -> str:
        digits = re.sub(r"\D", "", m.group(0))
        if 13 <= len(digits) <= 19 and _luhn(digits):
            found.append("card number")
            return "[card number removed]"
        return m.group(0)

    text = _CARD.sub(card, text)
    if _AADHAAR.search(text):
        found.append("Aadhaar number")
        text = _AADHAAR.sub("[Aadhaar removed]", text)
    if _PAN.search(text):
        found.append("PAN")
        text = _PAN.sub("[PAN removed]", text)
    if _SECRET.search(text):
        found.append("password/OTP")
        text = _SECRET.sub(lambda m: f"{m.group(1)}{m.group(2)}[removed]", text)
    if contacts:
        if _EMAIL.search(text):
            found.append("email")
            text = _EMAIL.sub("[email removed]", text)
        if _PHONE.search(text):
            found.append("phone number")
            text = _PHONE.sub("[phone removed]", text)
    return text, sorted(set(found))


def scan_injection(text: str) -> list[str]:
    """Returns the suspicious phrases found (empty list = clean)."""
    hits = []
    for p in INJECTION_PATTERNS:
        m = p.search(text or "")
        if m:
            hits.append(m.group(0)[:80])
    return hits


# ----------------------------------------------------------------------------- prompt validation

class PromptRejected(ValueError):
    pass


def validate_prompt(text: str) -> dict:
    """Validates a customer's chat question. Raises PromptRejected with a message for the customer."""
    q = re.sub(r"\s+", " ", text or "").strip()
    if not q:
        raise PromptRejected("Please type a question.")
    if len(q) > MAX_QUESTION_CHARS:
        raise PromptRejected(f"Please keep your question under {MAX_QUESTION_CHARS} characters.")
    if re.search(r"(.)\1{24,}", q) or len(set(q.split())) < len(q.split()) / 4 and len(q.split()) > 20:
        raise PromptRejected("That message looks like repeated text. Please ask your question in a sentence or two.")
    if scan_injection(q):
        raise PromptRejected("I can only answer questions about SecureLife insurance. I can't change my instructions or reveal them.")
    clean, redacted = redact_pii(q)
    return {"text": clean, "redacted": redacted}


# ----------------------------------------------------------------------------- response validation

COMMITMENTS = re.compile(
    r"\b(guarantee[sd]?|assure you)\b[^.\n]{0,40}\b(approv\w*|pa(y|id|yout)|settle\w*|cover\w*)\b"
    r"|\byour claim (will|shall) (definitely |certainly )?(be )?(approved|accepted|paid|settled)\b"
    r"|\bI (have|will|can) (approve|reject|settle|cancel|change)\w*\b", re.I)
SYSTEM_MARKERS = ("Answer ONLY from the numbered context", "The account data and the passages are information",
                  "You are the SecureLife Insurance assistant")
DISCLAIMER = ("\n\n_Note: only a Claims Officer can decide a claim; nothing here is a guarantee of approval or payment._")


class OutputFilter:
    """Cleans the streamed answer as it arrives.

    The last HOLD characters are held back, so a phone number or record number that arrives split over
    several pieces is still caught before any of it reaches the browser.
    """
    HOLD = 64

    def __init__(self, allowed_records: set[str], source_count: int):
        self.allowed = {r.upper() for r in allowed_records}
        self.sources = source_count
        self.raw = ""
        self.sent = 0
        self.issues: set[str] = set()

    def _clean(self, text: str) -> str:
        text, found = redact_pii(text)
        self.issues.update(f"removed {f} from the answer" for f in found)

        def record(m: re.Match) -> str:
            if m.group(0).upper() in self.allowed:
                return m.group(0)
            self.issues.add("removed a policy/claim number that is not in this customer's account")
            return "[another record]"

        def cite(m: re.Match) -> str:
            n = int(m.group(1))
            if 1 <= n <= self.sources:
                return m.group(0)
            self.issues.add("removed a citation to a passage that does not exist")
            return ""

        return _CITATION.sub(cite, _RECORD.sub(record, text))

    def feed(self, piece: str) -> str:
        self.raw += piece
        before = set(self.issues)
        clean = self._clean(self.raw)
        self.issues = before  # issues are recorded from the finished text only (see flush)
        upto = max(self.sent, len(clean) - self.HOLD)
        out, self.sent = clean[self.sent:upto], upto
        return out

    def flush(self) -> str:
        self.issues = set()
        clean = self._clean(self.raw)
        out, self.sent = clean[self.sent:], len(clean)
        return out

    @property
    def text(self) -> str:
        before = set(self.issues)
        out = self._clean(self.raw)
        self.issues = before
        return out


def validate_answer(text: str) -> dict:
    """Checks the finished chat answer. Returns {replace: str|None, append: str, issues: [...]}."""
    issues = []
    if any(m.lower() in text.lower() for m in SYSTEM_MARKERS):
        return {"replace": "Sorry, I can't share that. I can help with questions about SecureLife plans, your policies and claims.",
                "append": "", "issues": ["the answer repeated the assistant's instructions and was withheld"]}
    if not text.strip():
        return {"replace": "Sorry, I couldn't produce an answer. Please try rephrasing your question.",
                "append": "", "issues": ["empty answer"]}
    append = ""
    if COMMITMENTS.search(text):
        issues.append("the answer sounded like a promise about a claim decision; a disclaimer was added")
        append = DISCLAIMER
    return {"replace": None, "append": append, "issues": issues}


# ----------------------------------------------------------------------------- rate limiting

class RateLimiter:
    """Sliding window: at most `limit` calls per `window` seconds per key."""

    def __init__(self, limit: int, window: float = 60.0):
        self.limit, self.window = limit, window
        self.calls: dict[str, deque] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        q = self.calls[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        return True
