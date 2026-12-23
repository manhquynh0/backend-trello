import StatusCodes from 'http-status-codes'
import { cardService } from '~/services/cardService'

const createdNew = async (req, res, next) => {
  try {
    const createdcard = await cardService.createNew(req.body, req.jwtDecoded)
    res.status(StatusCodes.CREATED).json(createdcard)
  } catch (error) {
    next(error)
  }
}

const getDetails = async (req, res, next) => {
  try {
    const cardId = req.params.id
    const card = await cardService.getDetails(cardId)
    res.status(StatusCodes.OK).json(card)
  } catch (error) {
    next(error)
  }
}

const updated = async (req, res, next) => {
  try {
    const cardId = req.params.id
    const userInfor = req.jwtDecoded
    const cardCoverFile = req.files?.cardCover?.[0]
    const attachmentsFiles = req.files?.attachments?.[0]
    const updated = await cardService.updatedCard(cardId, req.body, cardCoverFile, attachmentsFiles, userInfor)
    res.status(StatusCodes.CREATED).json(updated)
  } catch (error) {
    next(error)
  }
}

const deleteAttachment = async (req, res, next) => {
  try {
    const cardId = req.params.cardId
    const attachmentId = req.params.publicId || req.params[0]
    const updatedCard = await cardService.deleteAttachment(cardId, attachmentId, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updatedCard)
  } catch (error) {
    next(error)
  }
}

const createdAttachment = async (req, res, next) => {
  try {
    const cardId = req.params.id
    const userInfor = req.jwtDecoded
    const updated = await cardService.createdAttachment(cardId, req.body, userInfor)
    res.status(StatusCodes.CREATED).json(updated)
  } catch (error) {
    next(error)
  }
}

const archivedCard = async (req, res, next) => {
  try {
    const cardId = req.params.id
    const updatedCard = await cardService.archivedCard(cardId, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updatedCard)
  } catch (error) {
    next(error)
  }
}

const getArchivedByBoard = async (req, res, next) => {
  try {
    const cards = await cardService.getArchivedByBoard(req.params.id)
    res.status(StatusCodes.OK).json(cards)
  } catch (error) {
    next(error)
  }
}

const restoreCard = async (req, res, next) => {
  try {
    const card = await cardService.restoreCard(req.params.id, req.jwtDecoded)
    res.status(StatusCodes.OK).json(card)
  } catch (error) {
    next(error)
  }
}

const deleteCardPermanently = async (req, res, next) => {
  try {
    const result = await cardService.deleteCardPermanently(req.params.id)
    res.status(StatusCodes.OK).json(result)
  } catch (error) {
    next(error)
  }
}

const getMyCalendarCards = async (req, res, next) => {
  try {
    const cards = await cardService.getMyCalendarCards(req.jwtDecoded._id)
    res.status(StatusCodes.OK).json(cards)
  } catch (error) {
    next(error)
  }
}

const createdChecklist = async (req, res, next) => {
  try {
    const cardId = req.params.id
    const updated = await cardService.createdChecklist(cardId, req.body, req.jwtDecoded)
    res.status(StatusCodes.CREATED).json(updated)
  } catch (error) {
    next(error)
  }
}

const updatedChecklist = async (req, res, next) => {
  try {
    const updated = await cardService.updatedChecklist(req.params.id, req.params.checklistId, req.body, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updated)
  } catch (error) {
    next(error)
  }
}

const deletedChecklist = async (req, res, next) => {
  try {
    const updated = await cardService.deletedChecklist(req.params.id, req.params.checklistId, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updated)
  } catch (error) {
    next(error)
  }
}

const createdChecklistItem = async (req, res, next) => {
  try {
    const updated = await cardService.createdChecklistItem(req.params.id, req.params.checklistId, req.body, req.jwtDecoded)
    res.status(StatusCodes.CREATED).json(updated)
  } catch (error) {
    next(error)
  }
}

const updatedChecklistItem = async (req, res, next) => {
  try {
    const updated = await cardService.updatedChecklistItem(req.params.id, req.params.checklistId, req.params.itemId, req.body, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updated)
  } catch (error) {
    next(error)
  }
}

const deletedChecklistItem = async (req, res, next) => {
  try {
    const updated = await cardService.deletedChecklistItem(req.params.id, req.params.checklistId, req.params.itemId, req.jwtDecoded)
    res.status(StatusCodes.OK).json(updated)
  } catch (error) {
    next(error)
  }
}

export const cardController = {
  createdNew,
  getDetails,
  updated,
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