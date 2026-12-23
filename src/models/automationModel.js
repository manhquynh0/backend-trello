import Joi from 'joi'
import { ObjectId } from 'mongodb'
import { GET_DB } from '~/config/database'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '~/utils/validators'

const AUTOMATION_COLLECTION_NAME = 'automations'

export const TRIGGER_TYPES = {
  MOVE_TO_COLUMN: 'MOVE_TO_COLUMN',
  CHECKLIST_COMPLETED: 'CHECKLIST_COMPLETED',
  DUE_DATE_OVERDUE: 'DUE_DATE_OVERDUE'
}

export const ACTION_TYPES = {
  MARK_COMPLETE: 'MARK_COMPLETE',
  MOVE_TO_COLUMN: 'MOVE_TO_COLUMN',
  NOTIFY: 'NOTIFY'
}

const INVALID_UPDATE_FIELDS = ['_id', 'boardId', 'createdBy', 'createdAt']

const AUTOMATION_COLLECTION_SCHEMA = Joi.object({
  boardId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
  name: Joi.string().required().min(3).max(100).trim().strict(),
  isActive: Joi.boolean().default(true),
  triggerType: Joi.string().valid(...Object.values(TRIGGER_TYPES)).required(),
  triggerColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, '').default(null),
  actionType: Joi.string().valid(...Object.values(ACTION_TYPES)).required(),
  targetColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, '').default(null),
  createdBy: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null).default(null),
  runCount: Joi.number().integer().min(0).default(0),
  lastRunAt: Joi.date().timestamp('javascript').default(null),
  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})

const createNew = async (data) => {
  const validated = await AUTOMATION_COLLECTION_SCHEMA.validateAsync(data, { abortEarly: false })
  const doc = {
    ...validated,
    boardId: new ObjectId(validated.boardId),
    triggerColumnId: validated.triggerColumnId ? new ObjectId(validated.triggerColumnId) : null,
    targetColumnId: validated.targetColumnId ? new ObjectId(validated.targetColumnId) : null,
    createdBy: validated.createdBy ? new ObjectId(validated.createdBy) : null
  }
  return await GET_DB().collection(AUTOMATION_COLLECTION_NAME).insertOne(doc)
}

const findOneById = async (ruleId) => {
  if (!ObjectId.isValid(ruleId?.toString())) return null
  return await GET_DB().collection(AUTOMATION_COLLECTION_NAME).findOne({
    _id: new ObjectId(ruleId),
    _destroy: false
  })
}

const findByBoardId = async (boardId, onlyActive = false) => {
  if (!ObjectId.isValid(boardId?.toString())) return []
  const query = {
    boardId: new ObjectId(boardId),
    _destroy: false
  }
  if (onlyActive) query.isActive = true
  return await GET_DB()
    .collection(AUTOMATION_COLLECTION_NAME)
    .find(query)
    .sort({ createdAt: -1 })
    .toArray()
}

const findActiveByTrigger = async (boardId, triggerType) => {
  if (!ObjectId.isValid(boardId?.toString())) return []
  return await GET_DB()
    .collection(AUTOMATION_COLLECTION_NAME)
    .find({
      boardId: new ObjectId(boardId),
      triggerType,
      isActive: true,
      _destroy: false
    })
    .toArray()
}

const updateRule = async (ruleId, boardId, updateData) => {
  const payload = { ...updateData }
  Object.keys(payload).forEach(k => {
    if (INVALID_UPDATE_FIELDS.includes(k)) delete payload[k]
  })
  if (payload.triggerColumnId !== undefined) {
    payload.triggerColumnId = payload.triggerColumnId ? new ObjectId(payload.triggerColumnId) : null
  }
  if (payload.targetColumnId !== undefined) {
    payload.targetColumnId = payload.targetColumnId ? new ObjectId(payload.targetColumnId) : null
  }
  payload.updatedAt = Date.now()

  return await GET_DB().collection(AUTOMATION_COLLECTION_NAME).findOneAndUpdate(
    { _id: new ObjectId(ruleId), boardId: new ObjectId(boardId), _destroy: false },
    { $set: payload },
    { returnDocument: 'after' }
  )
}

const incrementRunCount = async (ruleId) => {
  return await GET_DB().collection(AUTOMATION_COLLECTION_NAME).updateOne(
    { _id: new ObjectId(ruleId) },
    { $inc: { runCount: 1 }, $set: { lastRunAt: Date.now() } }
  )
}

const deleteRule = async (ruleId, boardId) => {
  return await GET_DB().collection(AUTOMATION_COLLECTION_NAME).findOneAndUpdate(
    { _id: new ObjectId(ruleId), boardId: new ObjectId(boardId), _destroy: false },
    { $set: { _destroy: true, updatedAt: Date.now() } },
    { returnDocument: 'after' }
  )
}

export const automationModel = {
  AUTOMATION_COLLECTION_NAME,
  TRIGGER_TYPES,
  ACTION_TYPES,
  createNew,
  findOneById,
  findByBoardId,
  findActiveByTrigger,
  updateRule,
  incrementRunCount,
  deleteRule
}
