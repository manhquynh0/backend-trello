import Joi from 'joi'
import {
  OBJECT_ID_RULE,
  OBJECT_ID_RULE_MESSAGE
} from '~/utils/validators'
import {
  ObjectId
} from 'mongodb'
import {
  GET_DB
} from '~/config/database'
import {
  EMAIL_RULE,
  EMAIL_RULE_MESSAGE

} from '~/utils/validators'
import { userModel } from './userModel'
import { labelModel } from './labelModel'
// Define Collection (name & schema)
const CARD_COLLECTION_NAME = 'cards'
const INVALID_UPDATE_FIELDS = ['_id', 'boardId', 'createdAt']
const CARD_COLLECTION_SCHEMA = Joi.object({
  boardId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
  columnId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
  title: Joi.string().required().min(3).max(50).trim().strict(),
  cover: Joi.string().default(null),
  memberIds: Joi.array().items(Joi.string()).default([]),
  attachments: Joi.array().items({
    publicId: Joi.string().optional(),
    url: Joi.string().required(),
    filetype: Joi.string().required().optional(),
    name: Joi.string().required().min(3).max(50).trim().strict(),
    createdAt: Joi.date().timestamp('javascript').default(null),
    userId: Joi.string()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),
    userAvatar: Joi.string(),
    userDisplayName: Joi.string().required().min(3).max(50).trim().strict()
  }).default([]),
  checkList: Joi.array().items({
    _id: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
    name: Joi.string().required().min(3).max(50).trim().strict(),
    isSuccess: Joi.boolean().default(false),
    subItems: Joi.array().items({
      _id: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
      name: Joi.string().required().min(3).max(50).trim().strict(),
      isSuccess: Joi.boolean().default(false)
    }).default([])
  }).default([])
  ,
  comments: Joi.array().items({
    userId: Joi.string()
      .pattern(OBJECT_ID_RULE)
      .message(OBJECT_ID_RULE_MESSAGE),

    userEmail: Joi.string()
      .pattern(EMAIL_RULE)
      .message(EMAIL_RULE_MESSAGE),

    userAvatar: Joi.string(),

    userDisplayName: Joi.string(),

    content: Joi.string(),

    // Chỗ này lưu ý vì dùng hàm $push để thêm comment
    // nên không set default Date.now luôn giống hàm insertOne khi create được.
    commentedAt: Joi.date().timestamp()
  }).default([]),
  description: Joi.string().optional(),
  startDate: Joi.date().timestamp('javascript').default(null),
  dueDate: Joi.date().timestamp('javascript').default(null),
  isComplete: Joi.boolean().default(false),
  priority: Joi.string().valid('P0', 'P1', 'P2', 'P3').allow(null).default(null),
  estimatedHours: Joi.number().min(0).max(9999).allow(null).default(null),
  customFields: Joi.array().items(
    Joi.object({
      _id: Joi.string().required(),
      name: Joi.string().required().min(1).max(60).trim(),
      type: Joi.string().valid('text', 'number', 'checkbox', 'date', 'url').default('text'),
      value: Joi.any().allow(null)
    })
  ).default([]),
  activities: Joi.array().items({
    _id: Joi.string(),
    type: Joi.string().required(),
    message: Joi.string().required(),
    userId: Joi.string().allow(null).default(null),
    userDisplayName: Joi.string().allow(null, '').default('Hệ thống'),
    userAvatar: Joi.string().allow(null, '').default(null),
    meta: Joi.object().optional(),
    createdAt: Joi.date().timestamp('javascript').default(Date.now)
  }).default([]),
  remindersSent: Joi.object({
    dueDateSnapshot: Joi.number().allow(null).default(null),
    before24h: Joi.number().allow(null).default(null),
    overdue: Joi.number().allow(null).default(null)
  }).default({ dueDateSnapshot: null, before24h: null, overdue: null }),
  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})
const validateBeforeCreate = async (data) => {
  return await CARD_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}
const createNew = async (data) => {
  try {
    const validatedData = await validateBeforeCreate(data)
    const newAddCard = {
      ...validatedData,
      columnId: new ObjectId(validatedData.columnId),
      boardId: new ObjectId(validatedData.boardId)
    }
    const createdcard = await GET_DB().collection(CARD_COLLECTION_NAME).insertOne(newAddCard)
    return createdcard
  } catch (error) {
    throw new Error(error)

  }
}
const findOneById = async (id) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOne({
      _id: new ObjectId(id)
    })
    return result
  } catch (error) {
    throw new Error(error)
  }
}
const updatedCard = async (cardId, updateData) => {
  try {
    const payload = { ...updateData }
    Object.keys(payload).forEach(fieldName => {
      if (INVALID_UPDATE_FIELDS.includes(fieldName)) {
        delete payload[fieldName]
      }
    })
    // Luôn chuẩn hóa columnId về ObjectId để khớp kiểu dữ liệu khi lookup/query
    if (payload.columnId && ObjectId.isValid(payload.columnId.toString())) {
      payload.columnId = new ObjectId(payload.columnId.toString())
    }
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(cardId)
    }, {
      $set: payload

    }, {
      returnDocument: 'after'
    })
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}
const unshiftComment = async (cardId, commentData) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(cardId)
    }, {
      $push: {
        comments: {
          $each: [commentData],
          $position: 0
        }
      }

    }, {
      returnDocument: 'after'
    })
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}

const unshiftAttachment = async (cardId, attachmentData) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(cardId)
    }, {
      $push: {
        attachments: {
          $each: [attachmentData],
          $position: 0
        }
      }
    }, {
      returnDocument: 'after'
    })
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}

const updateMembers = async (cardId, incomingMemberInfo) => {
  try {
    let updateCondition = {}
    if (incomingMemberInfo.action === 'ADD') {
      updateCondition = { $push: { memberIds: new ObjectId(incomingMemberInfo.userId) } }
    }
    if (incomingMemberInfo.action === 'REMOVE') {
      updateCondition = { $pull: { memberIds: new ObjectId(incomingMemberInfo.userId) } }
    }

    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      { _id: new ObjectId(cardId) },
      updateCondition,
      { returnDocument: 'after' }
    )
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}

const getDetails = async (cardId) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).aggregate([
      {
        $match: {
          _id: new ObjectId(cardId),
          _destroy: false
        }
      },
      {
        $lookup: {
          from: labelModel.LABEL_COLLECTION_NAME,
          localField: '_id',
          foreignField: 'cardId',
          as: 'labels',
          pipeline: [
            { $match: { _destroy: false } },
            { $project: { _id: 1, name: 1, color: 1, isActive: 1, cardId: 1 } }
          ]
        }
      },
      {
        $lookup: {
          from: userModel.USER_COLLECTION_NAME,
          localField: 'memberIds',
          foreignField: '_id',
          as: 'members',
          pipeline: [{ $project: { password: 0, verifyToken: 0 } }]
        }
      }
    ]).toArray()

    return result[0] || null
  } catch (error) {
    throw new Error(error)
  }
}

const deleteAttachment = async (cardId, attachmentId) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      {
        _id: new ObjectId(cardId)
      },
      { $pull: { attachments: { publicId: attachmentId } } },
      { returnDocument: 'after' }
    )
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}
const archivedCard = async (cardId) => {
  try {
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      {
        _id: new ObjectId(cardId)
      },
      { $set: { _destroy: true, updatedAt: Date.now() } },
      { returnDocument: 'after' }
    )
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}


const createdChecklist = async (cardId, checklistData) => {
  try {
    const data = {
      ...checklistData,
      _id: new ObjectId()
    }
    // Thêm label vào cuối mảng labels
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      { _id: new ObjectId(cardId) },
      { $push: { checkList: data } },
      { returnDocument: 'after' }
    )
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}
const createdChecklistItem = async (cardId, checklistId, checklistItemData) => {
  try {
    const data = {
      ...checklistItemData,
      _id: new ObjectId()
    }
    const result = await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      {
        _id: new ObjectId(cardId),
        'checkList._id': {
          $in: [new ObjectId(checklistId), checklistId]
        }
      },
      { $push: { 'checkList.$.subItems': data } },
      { returnDocument: 'after' }
    )
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}

const sameId = (a, b) => a?.toString() === b?.toString()

const updatedChecklist = async (cardId, checklistId, updateData) => {
  const card = await findOneById(cardId)
  if (!card) return null
  let found = false
  const nextList = (card.checkList || []).map(list => {
    if (!sameId(list._id, checklistId)) return list
    found = true
    return {
      ...list,
      ...(updateData.name !== undefined ? { name: updateData.name } : {}),
      ...(updateData.isSuccess !== undefined ? { isSuccess: updateData.isSuccess } : {})
    }
  })
  if (!found) return null
  return await updatedCard(cardId, { checkList: nextList, updatedAt: Date.now() })
}

const deletedChecklist = async (cardId, checklistId) => {
  const card = await findOneById(cardId)
  if (!card) return null
  const prevLen = (card.checkList || []).length
  const nextList = (card.checkList || []).filter(list => !sameId(list._id, checklistId))
  if (nextList.length === prevLen) return null
  return await updatedCard(cardId, { checkList: nextList, updatedAt: Date.now() })
}

const updatedChecklistItem = async (cardId, checklistId, itemId, updateData) => {
  const card = await findOneById(cardId)
  if (!card) return null
  let foundList = false
  let foundItem = false
  const nextList = (card.checkList || []).map(list => {
    if (!sameId(list._id, checklistId)) return list
    foundList = true
    const nextSubItems = (list.subItems || []).map(item => {
      if (!sameId(item._id, itemId)) return item
      foundItem = true
      return {
        ...item,
        ...(updateData.name !== undefined ? { name: updateData.name } : {}),
        ...(updateData.isSuccess !== undefined ? { isSuccess: updateData.isSuccess } : {})
      }
    })
    const isListSuccess = nextSubItems.length > 0 && nextSubItems.every(i => i.isSuccess === true)
    return {
      ...list,
      subItems: nextSubItems,
      isSuccess: isListSuccess
    }
  })
  if (!foundList || !foundItem) return null
  return await updatedCard(cardId, { checkList: nextList, updatedAt: Date.now() })
}

const deletedChecklistItem = async (cardId, checklistId, itemId) => {
  const card = await findOneById(cardId)
  if (!card) return null
  let foundList = false
  let foundItem = false
  const nextList = (card.checkList || []).map(list => {
    if (!sameId(list._id, checklistId)) return list
    foundList = true
    const nextSubItems = (list.subItems || []).filter(item => {
      if (sameId(item._id, itemId)) {
        foundItem = true
        return false
      }
      return true
    })
    const isListSuccess = nextSubItems.length > 0 && nextSubItems.every(i => i.isSuccess === true)
    return { ...list, subItems: nextSubItems, isSuccess: isListSuccess }
  })
  if (!foundList || !foundItem) return null
  return await updatedCard(cardId, { checkList: nextList, updatedAt: Date.now() })
}

const appendActivity = async (cardId, activityData) => {
  try {
    const entry = {
      _id: new ObjectId().toString(),
      type: activityData.type,
      message: activityData.message,
      userId: activityData.userId ? activityData.userId.toString() : null,
      userDisplayName: activityData.userDisplayName || 'Hệ thống',
      userAvatar: activityData.userAvatar || null,
      meta: activityData.meta || {},
      createdAt: Date.now()
    }
    return await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      { _id: new ObjectId(cardId) },
      {
        $push: {
          activities: {
            $each: [entry],
            $position: 0,
            $slice: 100
          }
        }
      },
      { returnDocument: 'after' }
    )
  } catch (error) {
    throw new Error(error)
  }
}

const findCardsNeedingReminder = async (now, windowMs) => {
  return await GET_DB().collection(CARD_COLLECTION_NAME).find({
    _destroy: false,
    isComplete: { $ne: true },
    $or: [
      { dueDate: { $type: 'number', $lte: now + windowMs } },
      { dueDate: { $type: 'string', $ne: '' } }
    ]
  }).toArray()
}

const markReminderSent = async (cardId, dueDateSnapshot, milestoneField, sentAt) => {
  const fieldKey = `remindersSent.${milestoneField}`
  // Nếu dueDate đã đổi so với snapshot cũ -> reset mốc gửi rồi đánh dấu mốc mới nguyên tử
  const existing = await findOneById(cardId)
  if (!existing) return null
  const currentSnap = existing.remindersSent?.dueDateSnapshot ?? null
  if (currentSnap !== dueDateSnapshot) {
    return await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
      {
        _id: new ObjectId(cardId),
        'remindersSent.dueDateSnapshot': currentSnap
      },
      {
        $set: {
          remindersSent: {
            dueDateSnapshot,
            before24h: milestoneField === 'before24h' ? sentAt : null,
            overdue: milestoneField === 'overdue' ? sentAt : null
          }
        }
      },
      { returnDocument: 'after' }
    )
  }

  return await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
    {
      _id: new ObjectId(cardId),
      'remindersSent.dueDateSnapshot': dueDateSnapshot,
      [fieldKey]: null
    },
    { $set: { [fieldKey]: sentAt } },
    { returnDocument: 'after' }
  )
}

const countActiveByColumnId = async (columnId) => {
  if (!columnId || !ObjectId.isValid(columnId.toString())) return 0
  return await GET_DB().collection(CARD_COLLECTION_NAME).countDocuments({
    columnId: new ObjectId(columnId.toString()),
    _destroy: false
  })
}

const findArchivedByBoardId = async (boardId) => {
  if (!boardId || !ObjectId.isValid(boardId.toString())) return []
  return await GET_DB()
    .collection(CARD_COLLECTION_NAME)
    .find({
      boardId: new ObjectId(boardId.toString()),
      _destroy: true
    })
    .sort({ updatedAt: -1, createdAt: -1 })
    .toArray()
}

const restoreCard = async (cardId) => {
  return await GET_DB().collection(CARD_COLLECTION_NAME).findOneAndUpdate(
    { _id: new ObjectId(cardId), _destroy: true },
    { $set: { _destroy: false, updatedAt: Date.now() } },
    { returnDocument: 'after' }
  )
}

const deleteCardPermanently = async (cardId) => {
  return await GET_DB().collection(CARD_COLLECTION_NAME).deleteOne({
    _id: new ObjectId(cardId),
    _destroy: true
  })
}

const findMyCardsByUserId = async (userId) => {
  if (!userId || !ObjectId.isValid(userId.toString())) return []
  const uid = new ObjectId(userId.toString())
  return await GET_DB().collection(CARD_COLLECTION_NAME).aggregate([
    {
      $match: {
        _destroy: false,
        memberIds: uid
      }
    },
    {
      $lookup: {
        from: 'boards',
        localField: 'boardId',
        foreignField: '_id',
        as: 'boardInfo',
        pipeline: [
          {
            $match: {
              _destroy: false,
              $or: [{ ownerIds: uid }, { memberIds: uid }]
            }
          },
          { $project: { _id: 1, title: 1 } }
        ]
      }
    },
    { $match: { boardInfo: { $ne: [] } } },
    {
      $lookup: {
        from: 'columns',
        localField: 'columnId',
        foreignField: '_id',
        as: 'columnInfo',
        pipeline: [{ $project: { _id: 1, title: 1 } }]
      }
    },
    {
      $addFields: {
        boardTitle: { $arrayElemAt: ['$boardInfo.title', 0] },
        columnTitle: { $arrayElemAt: ['$columnInfo.title', 0] }
      }
    },
    { $project: { boardInfo: 0, columnInfo: 0 } },
    { $sort: { dueDate: 1, createdAt: -1 } }
  ]).toArray()
}

export const cardModel = {
  createNew,
  findOneById,
  countActiveByColumnId,
  findArchivedByBoardId,
  findMyCardsByUserId,
  restoreCard,
  deleteCardPermanently,
  CARD_COLLECTION_NAME,
  CARD_COLLECTION_SCHEMA,
  updatedCard,
  unshiftComment,
  unshiftAttachment,
  updateMembers,
  getDetails,
  deleteAttachment,
  archivedCard,
  createdChecklist,
  createdChecklistItem,
  updatedChecklist,
  deletedChecklist,
  updatedChecklistItem,
  deletedChecklistItem,
  appendActivity,
  findCardsNeedingReminder,
  markReminderSent
}