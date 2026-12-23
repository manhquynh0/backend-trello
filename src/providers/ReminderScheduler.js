import { cardModel } from '~/models/cardModel'
import { userModel } from '~/models/userModel'
import { emailService } from '~/services/emailService'
import { automationService } from '~/services/automationService'

const CHECK_INTERVAL_MS = 60 * 1000 // Kiểm tra mỗi 1 phút
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

let timerId = null
let initialTimerId = null
let isRunning = false

const runDueDateReminderPass = async (io) => {
  if (isRunning) return
  isRunning = true
  try {
    const now = Date.now()
    const cards = await cardModel.findCardsNeedingReminder(now, TWENTY_FOUR_HOURS_MS)

    for (const card of cards) {
      if (!card?.dueDate) continue
      const dueTs = typeof card.dueDate === 'number' ? card.dueDate : new Date(card.dueDate).getTime()
      if (!Number.isFinite(dueTs)) continue
      const diff = dueTs - now
      if (diff > TWENTY_FOUR_HOURS_MS) continue
      const milestone = diff <= 0 ? 'overdue' : 'before24h'
      const dueDateSnapshot = dueTs

      // Kiểm tra và đánh dấu nguyên tử: mỗi mốc (before24h / overdue) chỉ gửi 1 lần cho mỗi hạn chót
      const marked = await cardModel.markReminderSent(card._id, dueDateSnapshot, milestone, now)
      if (!marked) continue

      const memberIds = (card.memberIds || []).map(id => id.toString())
      for (const uid of memberIds) {
        try {
          const user = await userModel.findOneById(uid)
          if (user?.email) {
            await emailService.sendDueDateReminderEmail(user, card, milestone)
          }
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error('[ReminderScheduler] Email send failed:', err.message)
        }
      }

      if (milestone === 'overdue') {
        await automationService.onCardOverdue(card, io)
      }
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[ReminderScheduler] Pass error:', error.message)
  } finally {
    isRunning = false
  }
}

export const startReminderScheduler = (io) => {
  if (timerId || initialTimerId) return
  initialTimerId = setTimeout(() => {
    initialTimerId = null
    runDueDateReminderPass(io)
  }, 15 * 1000)
  timerId = setInterval(() => runDueDateReminderPass(io), CHECK_INTERVAL_MS)
  if (typeof timerId.unref === 'function') timerId.unref()
  if (typeof initialTimerId.unref === 'function') initialTimerId.unref()
}

export const stopReminderScheduler = () => {
  if (initialTimerId) {
    clearTimeout(initialTimerId)
    initialTimerId = null
  }
  if (timerId) {
    clearInterval(timerId)
    timerId = null
  }
}
