import Joi from 'joi'
import StatusCodes from 'http-status-codes'
import ApiError from '~/utils/ApiError'
import { OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE } from '~/utils/validators'
import { TRIGGER_TYPES, ACTION_TYPES } from '~/models/automationModel'

const createNew = async (req, res, next) => {
  const schema = Joi.object({
    name: Joi.string().required().min(3).max(100).trim().strict(),
    isActive: Joi.boolean().default(true),
    triggerType: Joi.string().valid(...Object.values(TRIGGER_TYPES)).required(),
    triggerColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, '').optional(),
    actionType: Joi.string().valid(...Object.values(ACTION_TYPES)).required(),
    targetColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, '').optional()
  })
  try {
    await schema.validateAsync(req.body, { abortEarly: false })
    const { triggerType, actionType, triggerColumnId, targetColumnId } = req.body

    if (triggerType === TRIGGER_TYPES.MOVE_TO_COLUMN && actionType === ACTION_TYPES.MARK_COMPLETE && !triggerColumnId) {
      return next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Vui lòng chọn cột kích hoạt (X)!'))
    }
    if (triggerType === TRIGGER_TYPES.CHECKLIST_COMPLETED && actionType === ACTION_TYPES.MOVE_TO_COLUMN && !targetColumnId) {
      return next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Vui lòng chọn cột đích để chuyển thẻ!'))
    }
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

const updateRule = async (req, res, next) => {
  const schema = Joi.object({
    name: Joi.string().min(3).max(100).trim().strict(),
    isActive: Joi.boolean(),
    triggerType: Joi.string().valid(...Object.values(TRIGGER_TYPES)),
    triggerColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, ''),
    actionType: Joi.string().valid(...Object.values(ACTION_TYPES)),
    targetColumnId: Joi.string().pattern(OBJECT_ID_RULE).message(OBJECT_ID_RULE_MESSAGE).allow(null, '')
  }).min(1)
  try {
    await schema.validateAsync(req.body, { abortEarly: false })
    next()
  } catch (error) {
    next(new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, new Error(error).message))
  }
}

export const automationValidations = {
  createNew,
  updateRule
}
