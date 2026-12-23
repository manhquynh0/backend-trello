import { StatusCodes } from 'http-status-codes'
import ApiError from '../utils/ApiError'
import { cardModel } from '~/models/cardModel'
import { columnModel } from '../models/columnModel'
import { CloudinaryProvider } from '~/providers/CloudinaryProvider'
import { redisHelper } from '~/helpers/redisHelper'
import { userModel } from '~/models/userModel'
import { v4 as uuid } from 'uuid'
import { ObjectId } from 'mongodb'
import { automationService } from '~/services/automationService'

const buildActor = async (userInfor) => {
  if (!userInfor?._id) return { userId: null, userDisplayName: 'Thành viên', userAvatar: null }
  const user = await userModel.findOneById(userInfor._id)
  return {
    userId: userInfor._id.toString(),
    userDisplayName: user?.displayName || user?.userName || userInfor.email || 'Thành viên',
    userAvatar: user?.avatar || null
  }
}

const invalidateCardAndBoard = async (cardId, boardId) => {
  await redisHelper.del(`card:${cardId}`)
  if (boardId) {
    await redisHelper.del(`board:${boardId}`)
  }
}

const MAX_CARDS_PER_COLUMN = 10

const createNew = async (reqBody, userInfor) => {
  const currentCardCount = await cardModel.countActiveByColumnId?.(reqBody.columnId)
  if (typeof currentCardCount === 'number' && currentCardCount >= MAX_CARDS_PER_COLUMN) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, `Mỗi cột chỉ được tối đa ${MAX_CARDS_PER_COLUMN} thẻ!`)
  }

  const payload = { ...reqBody }
  // Tự thêm người tạo thẻ vào memberIds để thành viên board tạo xong có thể sửa thẻ ngay
  if (userInfor?._id) {
    const existingIds = (payload.memberIds || []).map(id => id.toString())
    if (!existingIds.includes(userInfor._id.toString())) {
      payload.memberIds = [...existingIds, userInfor._id.toString()]
    }
  }

  const createdcard = await cardModel.createNew(payload)
  const getNewcard = await cardModel.findOneById(createdcard.insertedId)
  if (getNewcard) {
    await columnModel.pushCardOrderIds(getNewcard)
    const actor = await buildActor(userInfor)
    const column = await columnModel.findOneById(getNewcard.columnId)
    await cardModel.appendActivity(getNewcard._id, {
      ...actor,
      type: 'CARD_CREATED',
      message: `Đã tạo thẻ trong cột "${column?.title || ''}"`
    })
    if (reqBody.boardId) {
      await redisHelper.del(`board:${reqBody.boardId}`)
    }
    return await cardModel.findOneById(getNewcard._id)
  }
  return getNewcard
}

const getDetails = async (cardId) => {
  const key = `card:${cardId}`
  const cacheCard = await redisHelper.get(key)
  if (cacheCard) {
    return cacheCard
  }
  const card = await cardModel.getDetails(cardId)
  if (!card) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }
  await redisHelper.set(key, card)
  return card
}

const updatedCard = async (cardId, reqBody, cardCoverFile, attachmentsFiles, userInfor) => {
  const prevCard = await cardModel.findOneById(cardId)
  if (!prevCard) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }

  const updateData = {
    ...reqBody,
    updatedAt: Date.now()
  }
  const actor = await buildActor(userInfor)
  let updateCard = null
  let shouldCheckChecklistAutomation = false

  if (cardCoverFile) {
    const uploadResult = await CloudinaryProvider.streamUpload(cardCoverFile.buffer, 'card-covers')
    updateCard = await cardModel.updatedCard(cardId, {
      cover: uploadResult.secure_url,
      updatedAt: Date.now()
    })
    await cardModel.appendActivity(cardId, {
      ...actor,
      type: 'CARD_COVER_UPDATED',
      message: 'Đã cập nhật ảnh bìa của thẻ'
    })
  } else if (attachmentsFiles) {
    const uploadResult = await CloudinaryProvider.streamUpload(attachmentsFiles.buffer, 'attachments')
    const attachmentData = {
      publicId: uploadResult.public_id,
      url: uploadResult.secure_url,
      filetype: attachmentsFiles.mimetype,
      name: attachmentsFiles.originalname,
      createdAt: Date.now(),
      userId: actor.userId,
      userAvatar: actor.userAvatar,
      userDisplayName: actor.userDisplayName
    }
    updateCard = await cardModel.unshiftAttachment(cardId, attachmentData)
    await cardModel.appendActivity(cardId, {
      ...actor,
      type: 'ATTACHMENT_ADDED',
      message: `Đã đính kèm tệp "${attachmentsFiles.originalname}"`
    })
  } else if (updateData.commentToAdd) {
    const commentData = {
      ...updateData.commentToAdd,
      commentedAt: Date.now(),
      commentAt: Date.now(),
      userId: actor.userId,
      userEmail: userInfor?.email,
      userAvatar: actor.userAvatar || updateData.commentToAdd.userAvatar,
      userDisplayName: actor.userDisplayName || updateData.commentToAdd.userDisplayName
    }
    updateCard = await cardModel.unshiftComment(cardId, commentData)
  } else if (updateData.incomingMemberInfo) {
    updateCard = await cardModel.updateMembers(cardId, updateData.incomingMemberInfo)
    const action = updateData.incomingMemberInfo.action
    const targetUser = await userModel.findOneById(updateData.incomingMemberInfo.userId)
    await cardModel.appendActivity(cardId, {
      ...actor,
      type: action === 'ADD' ? 'MEMBER_JOINED' : 'MEMBER_LEFT',
      message: action === 'ADD'
        ? `Đã thêm ${targetUser?.displayName || 'thành viên'} vào thẻ`
        : `Đã gỡ ${targetUser?.displayName || 'thành viên'} khỏi thẻ`
    })
  } else {
    // Chuẩn hóa startDate / dueDate về epoch ms để MongoDB query & ReminderScheduler luôn chính xác
    const normalizeTimestamp = (value) => {
      if (value === null || value === '') return null
      const parsed = typeof value === 'number' ? value : new Date(value).getTime()
      return Number.isFinite(parsed) ? parsed : null
    }
    if (reqBody.startDate !== undefined) {
      updateData.startDate = normalizeTimestamp(reqBody.startDate)
    }
    if (reqBody.dueDate !== undefined) {
      updateData.dueDate = normalizeTimestamp(reqBody.dueDate)
    }

    const prevDueTs = prevCard.dueDate ? (typeof prevCard.dueDate === 'number' ? prevCard.dueDate : new Date(prevCard.dueDate).getTime()) : 0
    const nextDueTs = updateData.dueDate ? updateData.dueDate : 0
    const isDueDateChanged = reqBody.dueDate !== undefined && nextDueTs !== prevDueTs
    if (isDueDateChanged) {
      updateData.remindersSent = {
        dueDateSnapshot: null,
        before24h: null,
        overdue: null
      }
    }
    updateCard = await cardModel.updatedCard(cardId, updateData)

    if (reqBody.isComplete !== undefined && Boolean(reqBody.isComplete) !== Boolean(prevCard.isComplete)) {
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: reqBody.isComplete ? 'CARD_COMPLETED' : 'CARD_REOPENED',
        message: reqBody.isComplete ? 'Đã đánh dấu thẻ hoàn thành' : 'Đã chuyển thẻ về chưa hoàn thành'
      })
    }
    if (isDueDateChanged) {
      const dueText = updateData.dueDate ? new Date(updateData.dueDate).toLocaleString('vi-VN') : 'không có hạn'
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: 'CARD_DUE_DATE_UPDATED',
        message: `Đã đổi hạn chót thành ${dueText}`
      })
    }
    if (reqBody.title !== undefined && reqBody.title !== prevCard.title) {
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: 'CARD_TITLE_UPDATED',
        message: `Đã đổi tiêu đề thẻ thành "${reqBody.title}"`
      })
    }
    if (reqBody.priority !== undefined && reqBody.priority !== prevCard.priority) {
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: 'CARD_PRIORITY_UPDATED',
        message: reqBody.priority
          ? `Đã đặt độ ưu tiên ${reqBody.priority}`
          : 'Đã gỡ độ ưu tiên'
      })
    }
    if (reqBody.estimatedHours !== undefined && reqBody.estimatedHours !== prevCard.estimatedHours) {
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: 'CARD_ESTIMATE_UPDATED',
        message: reqBody.estimatedHours !== null
          ? `Đã ước tính ${reqBody.estimatedHours} giờ`
          : 'Đã xóa ước tính giờ'
      })
    }
    if (reqBody.customFields !== undefined) {
      await cardModel.appendActivity(cardId, {
        ...actor,
        type: 'CARD_CUSTOM_FIELDS_UPDATED',
        message: 'Đã cập nhật trường tùy chỉnh của thẻ'
      })
    }
    if (reqBody.checkList !== undefined) {
      shouldCheckChecklistAutomation = true
    }
  }

  // Khi card được đánh dấu hoàn thành, đẩy cardId xuống cuối cột trong DB
  if (typeof reqBody.isComplete === 'boolean' && reqBody.isComplete && updateCard?.columnId) {
    const column = await columnModel.findOneById(updateCard.columnId)
    if (column?.cardOrderIds?.length) {
      const nextOrderIds = column.cardOrderIds.filter(id => id.toString() !== cardId.toString())
      nextOrderIds.push(new ObjectId(cardId))
      await columnModel.updatedColumn(updateCard.columnId, {
        cardOrderIds: nextOrderIds,
        updatedAt: Date.now()
      })
    }
  }

  await invalidateCardAndBoard(cardId, updateCard?.boardId || prevCard.boardId)

  if (shouldCheckChecklistAutomation && updateCard) {
    const autoResult = await automationService.onChecklistUpdated(updateCard)
    if (autoResult.applied && autoResult.card) {
      updateCard = autoResult.card
    }
  }

  const latest = await cardModel.findOneById(cardId)
  return latest || updateCard
}

const deleteAttachment = async (cardId, attachmentId, userInfor) => {
  const result = await cardModel.deleteAttachment(cardId, attachmentId)
  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Attachment Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'ATTACHMENT_DELETED',
    message: 'Đã xóa một tệp đính kèm'
  })
  await invalidateCardAndBoard(cardId, result.boardId)
  return await cardModel.findOneById(cardId)
}

const createdAttachment = async (cardId, reqBody, userInfor) => {
  const attachment = { ...reqBody.attachments[0] }
  const actor = await buildActor(userInfor)

  const attachmentData = {
    ...attachment,
    publicId: uuid(),
    url: attachment.url,
    filetype: attachment.filetype,
    name: attachment.name,
    createdAt: Date.now(),
    userId: actor.userId,
    userAvatar: actor.userAvatar,
    userDisplayName: actor.userDisplayName
  }
  const created = await cardModel.unshiftAttachment(cardId, attachmentData)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'ATTACHMENT_ADDED',
    message: `Đã thêm liên kết/tệp "${attachment.name}"`
  })
  await invalidateCardAndBoard(cardId, created?.boardId)
  return await cardModel.findOneById(cardId)
}

const archivedCard = async (cardId, userInfor) => {
  const result = await cardModel.archivedCard(cardId)
  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }
  const actor = await buildActor(userInfor)
  const tasks = [
    cardModel.appendActivity(cardId, {
      ...actor,
      type: 'CARD_ARCHIVED',
      message: 'Đã lưu trữ thẻ'
    }),
    invalidateCardAndBoard(cardId, result.boardId)
  ]
  if (result.columnId) {
    tasks.push(
      columnModel.findOneById(result.columnId).then((column) => {
        if (!column?.cardOrderIds?.length) return null
        const nextOrderIds = column.cardOrderIds.filter(id => id.toString() !== cardId.toString())
        return columnModel.updatedColumn(result.columnId, { cardOrderIds: nextOrderIds, updatedAt: Date.now() })
      })
    )
  }
  await Promise.all(tasks)
  return result
}

const getArchivedByBoard = async (boardId) => {
  return await cardModel.findArchivedByBoardId(boardId)
}

const restoreCard = async (cardId, userInfor) => {
  const existing = await cardModel.findOneById(cardId)
  if (!existing || !existing._destroy) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }
  const column = existing.columnId ? await columnModel.findOneById(existing.columnId) : null
  if (!column || column._destroy) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Cột gốc không còn tồn tại để khôi phục thẻ!')
  }
  const currentCount = await cardModel.countActiveByColumnId(existing.columnId)
  if (typeof currentCount === 'number' && currentCount >= MAX_CARDS_PER_COLUMN) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, `Mỗi cột chỉ được tối đa ${MAX_CARDS_PER_COLUMN} thẻ!`)
  }

  const restored = await cardModel.restoreCard(cardId)
  if (!restored) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }
  const nextOrderIds = (column.cardOrderIds || []).filter(id => id.toString() !== cardId.toString())
  if (restored.isComplete) {
    nextOrderIds.push(new ObjectId(cardId))
  } else {
    nextOrderIds.unshift(new ObjectId(cardId))
  }
  const actor = await buildActor(userInfor)
  await Promise.all([
    columnModel.updatedColumn(existing.columnId, { cardOrderIds: nextOrderIds, updatedAt: Date.now() }),
    cardModel.appendActivity(cardId, {
      ...actor,
      type: 'CARD_RESTORED',
      message: `Đã khôi phục thẻ về cột "${column.title}"`
    }),
    invalidateCardAndBoard(cardId, restored.boardId)
  ])
  return await cardModel.findOneById(cardId)
}

const deleteCardPermanently = async (cardId) => {
  const existing = await cardModel.findOneById(cardId)
  if (!existing || !existing._destroy) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Chỉ có thể xóa vĩnh viễn thẻ đã lưu trữ!')
  }
  await cardModel.deleteCardPermanently(cardId)
  await invalidateCardAndBoard(cardId, existing.boardId)
  return { deleted: true, _id: cardId }
}

const getMyCalendarCards = async (userId) => {
  return await cardModel.findMyCardsByUserId(userId)
}

const createdChecklist = async (cardId, reqBody, userInfor) => {
  const checklistData = {
    ...reqBody,
    isSuccess: false,
    subItems: [],
    _id: new ObjectId().toString()
  }
  const created = await cardModel.createdChecklist(cardId, checklistData)
  if (!created) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'CHECKLIST_ADDED',
    message: `Đã thêm danh sách "${reqBody.name}"`
  })
  await invalidateCardAndBoard(cardId, created.boardId)
  return await cardModel.findOneById(cardId)
}

const updatedChecklist = async (cardId, checklistId, reqBody, userInfor) => {
  const updated = await cardModel.updatedChecklist(cardId, checklistId, reqBody)
  if (!updated) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card or Checklist Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'CHECKLIST_UPDATED',
    message: reqBody.name
      ? `Đã đổi tên danh sách thành "${reqBody.name}"`
      : (reqBody.isSuccess ? 'Đã đánh dấu hoàn thành danh sách' : 'Đã mở lại danh sách')
  })
  await invalidateCardAndBoard(cardId, updated.boardId)
  return await cardModel.findOneById(cardId)
}

const deletedChecklist = async (cardId, checklistId, userInfor) => {
  const updated = await cardModel.deletedChecklist(cardId, checklistId)
  if (!updated) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card or Checklist Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'CHECKLIST_DELETED',
    message: 'Đã xóa một danh sách công việc'
  })
  await invalidateCardAndBoard(cardId, updated.boardId)
  return await cardModel.findOneById(cardId)
}

const createdChecklistItem = async (cardId, checklistId, reqBody, userInfor) => {
  const checklistItemData = {
    ...reqBody,
    _id: new ObjectId().toString()
  }
  const result = await cardModel.createdChecklistItem(cardId, checklistId, checklistItemData)
  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card or Checklist Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'CHECKLIST_ITEM_ADDED',
    message: `Đã thêm mục "${reqBody.name}" vào checklist`
  })
  await invalidateCardAndBoard(cardId, result.boardId)
  return await cardModel.findOneById(cardId)
}

const updatedChecklistItem = async (cardId, checklistId, itemId, reqBody, userInfor) => {
  let updated = await cardModel.updatedChecklistItem(cardId, checklistId, itemId, reqBody)
  if (!updated) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card, Checklist or Item Not Found!')
  }
  const actor = await buildActor(userInfor)
  if (reqBody.isSuccess !== undefined) {
    await cardModel.appendActivity(cardId, {
      ...actor,
      type: reqBody.isSuccess ? 'CHECKLIST_ITEM_COMPLETED' : 'CHECKLIST_ITEM_REOPENED',
      message: reqBody.isSuccess ? 'Đã đánh dấu hoàn thành một mục checklist' : 'Đã bỏ hoàn thành một mục checklist'
    })
  } else if (reqBody.name) {
    await cardModel.appendActivity(cardId, {
      ...actor,
      type: 'CHECKLIST_ITEM_UPDATED',
      message: `Đã sửa mục checklist thành "${reqBody.name}"`
    })
  }
  await invalidateCardAndBoard(cardId, updated.boardId)

  // Kích hoạt Automation Rule #2: nếu toàn bộ checklist đều hoàn thành -> chuyển cột
  if (reqBody.isSuccess === true) {
    const autoResult = await automationService.onChecklistUpdated(updated)
    if (autoResult.applied && autoResult.card) {
      updated = autoResult.card
    }
  }

  return await cardModel.findOneById(cardId) || updated
}

const deletedChecklistItem = async (cardId, checklistId, itemId, userInfor) => {
  const updated = await cardModel.deletedChecklistItem(cardId, checklistId, itemId)
  if (!updated) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Card, Checklist or Item Not Found!')
  }
  const actor = await buildActor(userInfor)
  await cardModel.appendActivity(cardId, {
    ...actor,
    type: 'CHECKLIST_ITEM_DELETED',
    message: 'Đã xóa một mục khỏi checklist'
  })
  await invalidateCardAndBoard(cardId, updated.boardId)
  return await cardModel.findOneById(cardId)
}

export const cardService = {
  createNew,
  getDetails,
  updatedCard,
  deleteAttachment,
  createdAttachment,
  archivedCard,
  getArchivedByBoard,
  restoreCard,
  deleteCardPermanently,
  getMyCalendarCards,
  createdChecklist,
  updatedChecklist,
  deletedChecklist,
  createdChecklistItem,
  updatedChecklistItem,
  deletedChecklistItem
}
