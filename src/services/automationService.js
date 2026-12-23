import { StatusCodes } from 'http-status-codes'
import { ObjectId } from 'mongodb'
import ApiError from '~/utils/ApiError'
import { automationModel, TRIGGER_TYPES, ACTION_TYPES } from '~/models/automationModel'
import { cardModel } from '~/models/cardModel'
import { columnModel } from '~/models/columnModel'
import { redisHelper } from '~/helpers/redisHelper'

const getByBoard = async (boardId) => {
  return await automationModel.findByBoardId(boardId)
}

const createNew = async (boardId, userId, reqBody) => {
  const inserted = await automationModel.createNew({
    ...reqBody,
    boardId,
    createdBy: userId
  })
  return await automationModel.findOneById(inserted.insertedId)
}

const updateRule = async (boardId, ruleId, reqBody) => {
  if (!ObjectId.isValid(ruleId?.toString())) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'ruleId không hợp lệ!')
  }
  const updated = await automationModel.updateRule(ruleId, boardId, reqBody)
  if (!updated) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Không tìm thấy quy tắc tự động hóa!')
  }
  return updated
}

const deleteRule = async (boardId, ruleId) => {
  if (!ObjectId.isValid(ruleId?.toString())) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'ruleId không hợp lệ!')
  }
  const deleted = await automationModel.deleteRule(ruleId, boardId)
  if (!deleted) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Không tìm thấy quy tắc tự động hóa!')
  }
  return { deleted: true, _id: ruleId }
}

const isChecklistFullyCompleted = (card) => {
  const lists = card?.checkList || []
  const allItems = lists.flatMap(list => list?.subItems || [])
  if (allItems.length === 0) return false
  return allItems.every(item => item?.isSuccess === true)
}

const moveCardToColumnBottom = async (cardId, columnId) => {
  const column = await columnModel.findOneById(columnId)
  if (!column) return
  const currentIds = (column.cardOrderIds || []).filter(id => id.toString() !== cardId.toString())
  currentIds.push(new ObjectId(cardId))
  await columnModel.updatedColumn(columnId, {
    cardOrderIds: currentIds,
    updatedAt: Date.now()
  })
}

/**
 * Rule #1: Vào cột X -> đánh dấu hoàn thành (isComplete: true) và đẩy xuống cuối cột
 */
const onCardMovedToColumn = async (boardId, cardId, targetColumnId, context = {}) => {
  try {
    if (!boardId || !cardId || !targetColumnId) return { applied: false }
    const rules = await automationModel.findActiveByTrigger(boardId, TRIGGER_TYPES.MOVE_TO_COLUMN)
    const matched = rules.filter(r =>
      r.actionType === ACTION_TYPES.MARK_COMPLETE &&
      r.triggerColumnId?.toString() === targetColumnId.toString()
    )
    if (matched.length === 0) return { applied: false }

    const card = context.card || await cardModel.findOneById(cardId)
    if (!card || card._destroy || card.isComplete) return { applied: false }

    const targetCol = context.nextCol || await columnModel.findOneById(targetColumnId)
    const [updatedCard] = await Promise.all([
      cardModel.updatedCard(cardId, { isComplete: true, updatedAt: Date.now() }),
      moveCardToColumnBottom(cardId, targetColumnId),
      cardModel.appendActivity(cardId, {
        type: 'AUTOMATION_EXECUTED',
        message: `Tự động hóa "${matched[0].name}": đã đánh dấu hoàn thành khi vào cột "${targetCol?.title || ''}"`,
        userDisplayName: 'Hệ thống tự động'
      }),
      automationModel.incrementRunCount(matched[0]._id)
    ])
    await Promise.all([
      redisHelper.del(`card:${cardId}`),
      redisHelper.del(`board:${boardId}`)
    ])
    return { applied: true, rule: matched[0], card: updatedCard || { ...card, isComplete: true } }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[Automation] onCardMovedToColumn error:', error.message)
    return { applied: false }
  }
}

/**
 * Rule #2: Xong hết checklist -> chuyển card sang cột Y
 */
const onChecklistUpdated = async (card) => {
  try {
    if (!card?._id || !card?.boardId || !isChecklistFullyCompleted(card)) {
      return { applied: false, card }
    }
    const boardId = card.boardId.toString()
    const currentColId = card.columnId?.toString()
    const rules = await automationModel.findActiveByTrigger(boardId, TRIGGER_TYPES.CHECKLIST_COMPLETED)
    const matched = rules.filter(r =>
      r.actionType === ACTION_TYPES.MOVE_TO_COLUMN &&
      r.targetColumnId &&
      r.targetColumnId.toString() !== currentColId
    )
    if (matched.length === 0) return { applied: false, card }

    const rule = matched[0]
    const targetColId = rule.targetColumnId.toString()
    const targetCol = await columnModel.findOneById(targetColId)
    if (!targetCol || targetCol._destroy) return { applied: false, card }

    // Gỡ khỏi cột cũ
    if (currentColId) {
      const prevCol = await columnModel.findOneById(currentColId)
      if (prevCol) {
        const nextPrevIds = (prevCol.cardOrderIds || []).filter(id => id.toString() !== card._id.toString())
        await columnModel.updatedColumn(currentColId, { cardOrderIds: nextPrevIds, updatedAt: Date.now() })
      }
    }

    // Thêm vào cột đích
    const nextTargetIds = (targetCol.cardOrderIds || []).filter(id => id.toString() !== card._id.toString())
    if (card.isComplete) {
      nextTargetIds.push(new ObjectId(card._id))
    } else {
      nextTargetIds.unshift(new ObjectId(card._id))
    }
    await columnModel.updatedColumn(targetColId, { cardOrderIds: nextTargetIds, updatedAt: Date.now() })

    await cardModel.updatedCard(card._id, {
      columnId: new ObjectId(targetColId),
      updatedAt: Date.now()
    })
    await cardModel.appendActivity(card._id, {
      type: 'AUTOMATION_EXECUTED',
      message: `Tự động hóa "${rule.name}": đã hoàn tất checklist và chuyển sang cột "${targetCol.title}"`,
      userDisplayName: 'Hệ thống tự động'
    })
    await automationModel.incrementRunCount(rule._id)
    await redisHelper.del(`card:${card._id}`)
    await redisHelper.del(`board:${boardId}`)

    // Chuỗi tự động: nếu cột đích có Rule #1 (vào cột X -> hoàn thành) thì kích hoạt luôn 1 bước
    await onCardMovedToColumn(boardId, card._id.toString(), targetColId)

    const refreshed = await cardModel.findOneById(card._id)
    return { applied: true, rule, movedToColumnId: targetColId, card: refreshed || card }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[Automation] onChecklistUpdated error:', error.message)
    return { applied: false, card }
  }
}

/**
 * Rule #3: Quá hạn -> thông báo (gửi realtime tới các thành viên của thẻ + ghi activity)
 */
const onCardOverdue = async (card, io) => {
  try {
    if (!card?._id || !card?.boardId) return { applied: false }
    const boardId = card.boardId.toString()
    const rules = await automationModel.findActiveByTrigger(boardId, TRIGGER_TYPES.DUE_DATE_OVERDUE)
    const matched = rules.filter(r => r.actionType === ACTION_TYPES.NOTIFY)
    if (matched.length === 0) return { applied: false }

    const rule = matched[0]
    await cardModel.appendActivity(card._id, {
      type: 'AUTOMATION_EXECUTED',
      message: `Tự động hóa "${rule.name}": thẻ đã quá hạn`,
      userDisplayName: 'Hệ thống tự động'
    })
    await automationModel.incrementRunCount(rule._id)
    await redisHelper.del(`card:${card._id}`)

    if (io) {
      const payload = {
        _id: `overdue-${card._id}-${Date.now()}`,
        type: 'OVERDUE_AUTOMATION',
        boardId,
        cardId: card._id.toString(),
        cardTitle: card.title,
        dueDate: card.dueDate,
        ruleName: rule.name,
        message: `Thẻ "${card.title}" đã quá hạn!`,
        createdAt: Date.now()
      }
      const recipients = new Set((card.memberIds || []).map(id => id.toString()))
      recipients.forEach(uid => {
        io.to(`user:${uid}`).emit('BE_AUTOMATION_NOTIFICATION', payload)
      })
    }
    return { applied: true, rule }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[Automation] onCardOverdue error:', error.message)
    return { applied: false }
  }
}

export const automationService = {
  getByBoard,
  createNew,
  updateRule,
  deleteRule,
  onCardMovedToColumn,
  onChecklistUpdated,
  onCardOverdue
}
