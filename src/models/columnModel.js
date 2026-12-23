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
// Define Collection (name & schema)
const INVALID_UPDATE_FIELDS = ['_id', 'boardId', 'createdAt']
const COLUMN_COLLECTION_NAME = 'columns'
const COLUMN_COLLECTION_SCHEMA = Joi.object({
  boardId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
  title: Joi.string().required().min(3).max(50).trim().strict(),

  cardOrderIds: Joi.array().items(
    Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE)
  ).default([]),

  createdAt: Joi.date().timestamp('javascript').default(Date.now),
  updatedAt: Joi.date().timestamp('javascript').default(null),
  _destroy: Joi.boolean().default(false)
})
const validateBeforeCreate = async (data) => {
  return await COLUMN_COLLECTION_SCHEMA.validateAsync(data, {
    abortEarly: false
  })
}
const createNew = async (data) => {
  try {
    const validatedData = await validateBeforeCreate(data)
    const newAddColumn = {
      ...validatedData,
      boardId: new ObjectId(validatedData.boardId)
    }
    const createdColumn = await GET_DB().collection(COLUMN_COLLECTION_NAME).insertOne(newAddColumn)
    return createdColumn
  } catch (error) {
    throw new Error(error)

  }
}
const findOneById = async (id) => {
  try {
    const result = await GET_DB().collection(COLUMN_COLLECTION_NAME).findOne({
      _id: new ObjectId(id)
    })
    return result
  } catch (error) {
    throw new Error(error)
  }
}
const pushCardOrderIds = async (card) => {
  try {
    const result = await GET_DB().collection(COLUMN_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(card.columnId)
    }, {
      $push: {
        cardOrderIds: new ObjectId(card._id)
      }
    }, {
      ReturnDocument: 'after'
    })
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}
const updatedColumn = async (columnId, updateData) => {
  try {
    const payload = { ...updateData }
    Object.keys(payload).forEach(field => {
      if (INVALID_UPDATE_FIELDS.includes(field)) {
        delete payload[field]
      }
    })
    // Chuẩn hóa & khử trùng cardOrderIds về ObjectId để tránh lẫn string/ObjectId
    if (Array.isArray(payload.cardOrderIds)) {
      const seen = new Set()
      payload.cardOrderIds = payload.cardOrderIds
        .map(id => id?.toString())
        .filter(id => id && ObjectId.isValid(id) && !seen.has(id) && seen.add(id))
        .map(id => new ObjectId(id))
    }
    const result = await GET_DB().collection(COLUMN_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(columnId)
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
const deletedColumn = async (columnId) => {
  try {
    const result = await GET_DB().collection(COLUMN_COLLECTION_NAME).findOneAndUpdate({
      _id: new ObjectId(columnId)
    }, {
      $set: {
        _destroy: true
      }

    }, {
      returnDocument: 'after'
    })
    return result || null
  } catch (error) {
    throw new Error(error)
  }
}
export const columnModel = {
  createNew,
  findOneById,
  pushCardOrderIds,
  updatedColumn,
  deletedColumn,
  COLUMN_COLLECTION_NAME,
  COLUMN_COLLECTION_SCHEMA
}