// floor.js: the safety floor, run on the phone so it works offline.
// It is a browser copy of floor_level() in api/rules.py. The two must always agree.
// The AI step can only raise a level above this floor, never lower it.
import rules from '../../data/rules.json'
import questions from '../../data/questions.json'

// A higher number means more urgent.
export const RANK = { GREEN: 0, UNSURE: 1, AMBER: 2, RED: 3 }

// sign id -> level, taken from the doctor-reviewed rules file
const signLevel = Object.fromEntries(rules.signs.map((sign) => [sign.id, sign.level]))
const combinations = rules.combinations || []

// Returns whichever of the two levels is more urgent.
function higherLevel(levelA, levelB) {
  if (RANK[levelB] > RANK[levelA]) {
    return levelB
  }
  return levelA
}

// Every sign the worker ticked or described, plus every sign answered "yes" in a follow-up question.
function signsPresent(visit) {
  const present = new Set(visit.signs)
  for (const answer of visit.answers) {
    if (answer.answer === 'yes') {
      present.add(answer.sign)
    }
  }
  return present
}

// Anything that stops us calling the visit Green: unclear speech, a skipped question,
// an "unsure" answer, or a sign that is not in the rules file.
function isUnclear(visit, present) {
  if (visit.unclear || visit.skipped) {
    return true
  }
  if (visit.answers.some((answer) => answer.answer === 'unsure')) {
    return true
  }
  for (const id of present) {
    if (!signLevel[id]) {
      return true
    }
  }
  return false
}

export function currentLevel(visit) {
  const present = signsPresent(visit)
  let level = 'GREEN'

  // 1. each sign has its own level
  for (const id of present) {
    if (signLevel[id]) {
      level = higherLevel(level, signLevel[id])
    }
  }

  // 2. a "yes" answer can carry its own level
  for (const answer of visit.answers) {
    if (answer.answer === 'yes') {
      level = higherLevel(level, answer.levelIfYes)
    }
  }

  // 3. some signs together are worse than either alone
  for (const combo of combinations) {
    const allPresent = combo.signs.every((id) => present.has(id))
    if (allPresent) {
      level = higherLevel(level, combo.level)
    }
  }

  // Green is only allowed when the whole checklist was checked and nothing was unclear.
  if (level === 'GREEN') {
    if (isUnclear(visit, present) || !visit.checklistDone) {
      return 'UNSURE'
    }
  }
  return level
}

// The level we would reach if this follow-up question were answered "yes".
function levelIfAnsweredYes(question, visit) {
  const withSign = { ...visit, signs: [...visit.signs, question.sign] }
  const reached = RANK[currentLevel(withSign)]
  return Math.max(RANK[question.level_if_yes], reached)
}

// Next question that could still raise the level (directly, or by completing a combination).
// Returns null when there is nothing useful left to ask.
export function nextQuestion(visit) {
  // A skipped question must not hide the others, so ignore "skipped" here.
  const base = { ...visit, skipped: false }
  const levelNow = RANK[currentLevel(base)]
  const alreadyAsked = new Set(visit.answers.map((answer) => answer.qid))
  const prefix = visit.patient === 'mother' ? 'm_' : 'nb_'

  const candidates = questions.questions.filter((question) => {
    const forThisPatient = question.sign.startsWith(prefix)
    const notAskedYet = !alreadyAsked.has(question.id)
    const notTickedYet = !visit.signs.includes(question.sign)
    return forThisPatient && notAskedYet && notTickedYet && levelIfAnsweredYes(question, base) > levelNow
  })

  // Most urgent first. Array.sort is stable, so ties keep their order in questions.json.
  candidates.sort((a, b) => levelIfAnsweredYes(b, base) - levelIfAnsweredYes(a, base))
  return candidates[0] || null
}

export const TOPIC = {
  nb_not_feeding: ['Feeding', 'दूध'], nb_fever: ['Fever', 'बुखार'], nb_cold: ['Temperature', 'तापमान'],
  nb_fast_breathing: ['Breathing', 'साँस'], nb_diff_breathing: ['Breathing', 'साँस'], nb_fits: ['Fits', 'दौरे'],
  nb_sleepy: ['Alertness', 'सुस्ती'], nb_yellow: ['Colour', 'रंग'], nb_cord: ['Cord', 'नाल'], nb_no_cry: ['Cry', 'रोना'],
  m_headache: ['Headache', 'सिरदर्द'], m_vision: ['Vision', 'नज़र'], m_fits: ['Fits', 'दौरे'], m_bleeding: ['Bleeding', 'खून'],
  m_fever_discharge: ['Fever', 'बुखार'], m_belly_pain: ['Pain', 'दर्द'], m_breathless: ['Breathing', 'साँस'],
  m_baby_less: ['Movement', 'हलचल'], m_swelling: ['Swelling', 'सूजन'], m_water: ['Waters', 'पानी'], m_fever: ['Fever', 'बुखार'], m_foul_discharge: ['Discharge', 'स्राव'],   nb_chest_indrawing: ['Breathing', 'साँस'], nb_skin_pus: ['Skin', 'त्वचा'], nb_eye_pus: ['Eyes', 'आँखें'], nb_loose_stools: ['Stools', 'दस्त'],
  m_faint: ['Fainting', 'बेहोशी'], m_vag_bleed_preg: ['Bleeding', 'खून'], m_early_labour: ['Labour', 'प्रसव'], m_pale_weak: ['Weakness', 'कमज़ोरी'],
  m_urine_burning: ['Urine', 'पेशाब'], m_breast: ['Breast', 'स्तन'], m_stitches: ['Stitches', 'टाँके'], m_vomiting: ['Vomiting', 'उल्टी'],
}

// The level shown to the user: the AI's level once it has finished, otherwise the phone's own floor.
export function levelOf(visit) {
  const aiFinished = visit.agent && visit.agent.status === 'done'
  if (aiFinished) {
    return visit.agent.level
  }
  return currentLevel(visit)
}
