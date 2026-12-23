import express from 'express'
import {
  boardValidations
} from '~/validations/boardValidations'
import {
  boardController
} from '~/controllers/boardController'
import {
  authMiddleware
} from '~/middlewares/authMiddleware'
import { verifyPermission } from '~/middlewares/rabcMiddleware'
import { permission } from '~/config/rabcConfig'
import {
  multerUploadMiddleware
} from '~/middlewares/multerUpLoadMiddleware'
import { automationController } from '~/controllers/automationController'
import { automationValidations } from '~/validations/automationValidations'
import { cardController } from '~/controllers/cardController'
const Router = express.Router()
Router.route('/')
  .get(authMiddleware.isAuthorized, boardController.getBoards)
  .post(authMiddleware.isAuthorized, boardValidations.createdNew, boardController.createdNew)
Router.route('/supports/moving_cards')
  .put(authMiddleware.isAuthorized, verifyPermission([permission.MOVE_CARD]), boardValidations.movingCard, boardController.movingCard)
Router.route('/:id')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_BOARD]), boardController.getDetails)
  .put(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_BOARD]), multerUploadMiddleware.upload.single('boardCover'), boardValidations.updateBoard, boardController.updateBoard)
  .delete(authMiddleware.isAuthorized, verifyPermission([permission.DELETE_BOARD]), boardController.deleteBoard)
  .patch(authMiddleware.isAuthorized, verifyPermission([permission.ARCHIVE_BOARD]), boardController.archiveBoard)

Router.route('/:id/cards')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_BOARD]), boardController.getFilteredDetails)

Router.route('/:id/undodelete')
  .patch(authMiddleware.isAuthorized, verifyPermission([permission.RESTORE_BOARD]), boardController.undoBoard)

Router.route('/:id/archived-cards')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_BOARD]), cardController.getArchivedByBoard)

Router.route('/:id/automations')
  .get(authMiddleware.isAuthorized, verifyPermission([permission.VIEW_BOARD]), automationController.getByBoard)
  .post(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_BOARD]), automationValidations.createNew, automationController.createNew)

Router.route('/:id/automations/:ruleId')
  .put(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_BOARD]), automationValidations.updateRule, automationController.updateRule)
  .delete(authMiddleware.isAuthorized, verifyPermission([permission.UPDATE_BOARD]), automationController.deleteRule)


export default Router