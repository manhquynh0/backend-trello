import express from 'express'
import {
  cardValidations
} from '~/validations/cardValidations'
import {
  cardController
} from '~/controllers/cardController'
import { labelController } from '~/controllers/labelController'
import { labelValidations } from '~/validations/labelValidations'
import {
  authMiddleware
} from '~/middlewares/authMiddleware'
import {
  multerUploadMiddleware
} from '~/middlewares/multerUpLoadMiddleware'
import { verifyPermission } from '~/middlewares/rabcMiddleware'
import { permission } from '~/config/rabcConfig'

const Router = express.Router()

Router.route('/')
  .post(
    authMiddleware.isAuthorized,
    verifyPermission([permission.CREATE_CARD]),
    cardValidations.createdNew,
    cardController.createdNew
  )

// Đặt trước /:id để tránh route động nuốt mất 'my-calendar'
Router.route('/my-calendar')
  .get(authMiddleware.isAuthorized, cardController.getMyCalendarCards)

Router.route('/:id')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_CARD]), cardController.getDetails)
  .put(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    multerUploadMiddleware.upload.fields([{ name: 'cardCover', maxCount: 1 }, { name: 'attachments', maxCount: 10 }]),
    cardValidations.updated,
    cardController.updated
  )
  .patch(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_CARD]), cardController.archivedCard)

Router.route('/:id/restore')
  .patch(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_CARD]), cardController.restoreCard)

Router.route('/:id/permanent')
  .delete(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_CARD]), cardController.deleteCardPermanently)

Router.route('/:id/attachments')
  .post(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardValidations.createdAttachment,
    cardController.createdAttachment
  )

Router.route('/:cardId/attachments/:publicId(*)')
  .delete(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_CARD]), cardController.deleteAttachment)

Router.route('/:id/labels')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_CARD]), labelController.getLabels)
  .post(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    labelValidations.createNew,
    labelController.createNew
  )

Router.route('/:id/labels/:labelId')
  .put(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    labelValidations.updateLabel,
    labelController.updateLabel
  )
  .delete(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_CARD]), labelController.deleteLabel)

Router.route('/:id/checklist')
  .post(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardValidations.createdChecklist,
    cardController.createdChecklist
  )

Router.route('/:id/checklist/:checklistId')
  .post(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardValidations.createdChecklistItem,
    cardController.createdChecklistItem
  )
  .put(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardValidations.updatedChecklist,
    cardController.updatedChecklist
  )
  .delete(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardController.deletedChecklist
  )

Router.route('/:id/checklist/:checklistId/items/:itemId')
  .put(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardValidations.updatedChecklistItem,
    cardController.updatedChecklistItem
  )
  .delete(
    authMiddleware.isAuthorized,
    verifyPermission([permission.UPDATE_CARD]),
    cardController.deletedChecklistItem
  )

export default Router
