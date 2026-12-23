import Joi from 'joi'
import StatusCodes from 'http-status-codes'
import ApiError from '../utils/ApiError'
import {
  OBJECT_ID_RULE,
  OBJECT_ID_RULE_MESSAGE
} from '~/utils/validators'
const createdNew = async (req, res, next) => {
  const correctCondition = Joi.object({
    boardId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
    columnId: Joi.string().required().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
    title: Joi.string().required().min(3).max(50).trim().strict(),
    description: Joi.string().optional(),
    isComplete: Joi.boolean().default(false),
    priority: Joi.string().valid('P0', 'P1', 'P2', 'P3').allow(null).optional(),
    estimatedHours: Joi.number().min(0).max(9999).allow(null).optional(),
    customFields: Joi.array().items(
      Joi.object({
        _id: Joi.string().required(),
        name: Joi.string().required().min(1).max(60).trim(),
        type: Joi.string().valid('text', 'number', 'checkbox', 'date', 'url').default('text'),
        value: Joi.any().allow(null)
      })
    ).optional(),
    createdAt: Joi.date().timestamp('javascript').default(Date.now),
    updatedAt: Joi.date().timestamp('javascript').default(null),
    _destroy: Joi.boolean().default(false)

  })
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
const updated = async (req, res, next) => {
  const correctCondition = Joi.object({
    boardId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
    columnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE),
    title: Joi.string().min(3).max(50).trim().strict(),
    description: Joi.string().optional(),
    isComplete: Joi.boolean(),
    priority: Joi.string().valid('P0', 'P1', 'P2', 'P3').allow(null),
    estimatedHours: Joi.number().min(0).max(9999).allow(null),
    customFields: Joi.array().items(
      Joi.object({
        _id: Joi.string().required(),
        name: Joi.string().required().min(1).max(60).trim(),
        type: Joi.string().valid('text', 'number', 'checkbox', 'date', 'url').default('text'),
        value: Joi.any().allow(null)
      })
    ),
    createdAt: Joi.date().timestamp('javascript').default(Date.now),
    updatedAt: Joi.date().timestamp('javascript').default(null),
    _destroy: Joi.boolean().default(false)

  })
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false,
      allowUnknown: true
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
const createdAttachment = async (req, res, next) => {
  const correctCondition = Joi.object({
    attachments: Joi.array().items({
      publicId: Joi.string().optional(),
      url: Joi.string().required(),
      filetype: Joi.string().required(),
      name: Joi.string().required().min(3).max(50).trim().strict(),
      createdAt: Joi.date().timestamp('javascript').default(null),
      userId: Joi.string()
        .pattern(OBJECT_ID_RULE)
        .message(OBJECT_ID_RULE_MESSAGE),
      userAvatar: Joi.string(),
      userDisplayName: Joi.string()

    }).default([])
  })
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false,
      allowUnknown: true
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}

const createdChecklist = async (req, res, next) => {
  const correctCondition = Joi.object({
    name: Joi.string().required().min(3).max(50).trim().strict()
  })
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
const createdChecklistItem = async (req, res, next) => {
  const correctCondition = Joi.object({
    name: Joi.string().required().min(3).max(50).trim().strict(),
    isSuccess: Joi.boolean().default(false)
  })
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
const updatedChecklist = async (req, res, next) => {
  const correctCondition = Joi.object({
    name: Joi.string().min(3).max(50).trim().strict(),
    isSuccess: Joi.boolean()
  }).min(1)
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
const updatedChecklistItem = async (req, res, next) => {
  const correctCondition = Joi.object({
    name: Joi.string().min(3).max(50).trim().strict(),
    isSuccess: Joi.boolean()
  }).min(1)
  try {
    await correctCondition.validateAsync(req.body, {
      abortEarly: false
    })
    next()
  } catch (error) {
    const errorMessage = new Error(error).message
    const customError = new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, errorMessage)
    next(customError)
  }
}
export const cardValidations = {
  createdNew,
  updated,
  createdAttachment,
  createdChecklist,
  createdChecklistItem,
  updatedChecklist,
  updatedChecklistItem
}