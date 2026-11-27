"""Consent before a family's details are shared with a doctor.

OPEN FOR EXTENSION, CLOSED FOR MODIFICATION: a "verifier" is one way of checking who agreed. To add a new one
(for example DigiLocker later) write a new class and call register(); nothing else in the code changes.
The saved consent record stores the method and its strength, so old records stay honest after a new method arrives.

The tap verifier proves only that the family was shown the notice and that someone tapped Agree.
It does NOT prove the person is an identifiable adult parent. Its strength is 'notice_only'.
Legal sufficiency under DPDP Rule 10 is UNVERIFIED and needs a decision on who the data fiduciary is."""
import hashlib, json
from pathlib import Path

STRENGTH_ORDER = ['none', 'notice_only', 'verified_token']
VERIFIERS = {}


def register(cls):
    VERIFIERS[cls.method] = cls()
    return cls


class Verifier:
    method = ''
    strength = 'none'

    def check(self, evidence):
        """Return a dict of facts to store, or raise ValueError with a plain message."""
        raise NotImplementedError


@register
class TapVerifier(Verifier):
    method = 'tap'
    strength = 'notice_only'
    GIVEN_BY = ('mother', 'father', 'guardian', 'other')

    def check(self, evidence):
        if evidence.get('given_by') not in self.GIVEN_BY:
            raise ValueError('Say who agreed (mother, father, guardian or other).')
        if evidence.get('adult_declared') is not True:
            raise ValueError('The person agreeing must be an adult. A teenage mother needs her parent or guardian to agree.')
        return {'given_by': evidence['given_by'], 'adult_declared': True}


def strength_at_least(have, need):
    return STRENGTH_ORDER.index(have) >= STRENGTH_ORDER.index(need)


# ---------- the notice (itemised, plain words) ----------
NOTICES = {
    'v1': {
        'en': ('We will send these details to the doctor you are being referred to:\n'
               '- the name of the mother or baby\n- age\n- house number and village\n- your ASHA\'s phone number\n'
               'Why: so the doctor can find you and help.\n'
               'Who sees it: only the doctor at that health centre, and your ASHA.\n'
               'How long: it is erased {days} days after the case is closed.\n'
               'You can ask your ASHA to delete your family\'s data at any time.\n'
               'Tapping Agree records that you were told this. Nothing is sent if you do not agree.'),
        # NEEDS REVIEW BY A NATIVE HINDI READER before field use.
        'hi': ('हम ये जानकारी उस डॉक्टर को भेजेंगे जिसके पास आपको भेजा जा रहा है:\n'
               '- माँ या बच्चे का नाम\n- उम्र\n- घर का नंबर और गाँव\n- आपकी आशा का फ़ोन नंबर\n'
               'क्यों: ताकि डॉक्टर आपको ढूँढ सकें और मदद कर सकें।\n'
               'कौन देखेगा: केवल उस स्वास्थ्य केंद्र के डॉक्टर और आपकी आशा।\n'
               'कितने समय तक: मामला बंद होने के {days} दिन बाद यह मिटा दिया जाता है।\n'
               'आप कभी भी अपनी आशा से अपने परिवार की जानकारी मिटाने के लिए कह सकते हैं।\n'
               '"सहमत" दबाने का मतलब है कि आपको यह बताया गया। सहमत न हों तो कुछ नहीं भेजा जाएगा।'),
    }
}
CURRENT = 'v1'


def notice(lang, erase_days, version=CURRENT):
    text = NOTICES[version][lang if lang in NOTICES[version] else 'en'].replace('{days}', str(erase_days))
    return {'version': version, 'lang': lang if lang in NOTICES[version] else 'en', 'text': text,
            'hash': hashlib.sha256(text.encode()).hexdigest()}


def record_consent(db, referral_id, house_id, asha_id, body, erase_days, now):
    """Checks the evidence with the chosen verifier and saves who/how/when plus the exact words shown."""
    method = body.get('method', 'tap')
    v = VERIFIERS.get(method)
    if not v:
        raise ValueError('Unknown consent method.')
    n = notice(body.get('lang', 'en'), erase_days, body.get('notice_version', CURRENT))
    if body.get('notice_hash') != n['hash']:
        raise ValueError('The notice on screen is out of date. Please show it again.')
    facts = v.check(body.get('evidence') or {})
    row = {'referral_id': referral_id, 'house_id': house_id, 'asha_id': asha_id, 'method': v.method, 'strength': v.strength,
           'notice_version': n['version'], 'notice_lang': n['lang'], 'notice_text': n['text'], 'notice_hash': n['hash'],
           'facts': facts, 'given_at': now.isoformat()}
    return db.table('consents').insert(row).execute().data[0]
