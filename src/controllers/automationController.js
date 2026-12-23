import { StatusCodes } from 'http-status-codes'
import { automationService } from '~/services/automationService'

const getByBoard = async (req, res, next) => {
  try {
    const rules = await automationService.getByBoard(req.params.id)
    res.status(StatusCodes.OK).json(rules)
  } catch (error) {
    next(error)
  }
}

const createNew = async (req, res, next) => {
  try {
    const rule = await automationService.createNew(req.params.id, req.jwtDecoded._id, req.body)
    res.status(StatusCodes.CREATED).json(rule)
  } catch (error) {
    next(error)
  }
}

const updateRule = async (req, res, next) => {
  try {
    const rule = await automationService.updateRule(req.params.id, req.params.ruleId, req.body)
    res.status(StatusCodes.OK).json(rule)
  } catch (error) {
    next(error)
  }
}

const deleteRule = async (req, res, next) => {
  try {
    const result = await automationService.deleteRule(req.params.id, req.params.ruleId)
    res.status(StatusCodes.OK).json(result)
  } catch (error) {
    next(error)
  }
}

export const automationController = {
  getByBoard,
  createNew,
  updateRule,
  deleteRule
}
