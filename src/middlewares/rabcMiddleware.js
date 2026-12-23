// src/middlewares/rabcMiddleware.js

import { ObjectId } from 'mongodb'
import { roles, getAggregatedPermissions } from '~/config/rabcConfig'
import { boardModel } from '~/models/boardModel'
import { cardModel } from '~/models/cardModel'
import { columnModel } from '~/models/columnModel'
import { StatusCodes } from 'http-status-codes'
import ApiError from '~/utils/ApiError'

const toValidObjectId = (value) => {
  if (!value) return null
  const str = value.toString()
  return ObjectId.isValid(str) ? str : null
}

export const verifyPermission = (requiredPermissions = []) => async (req, res, next) => {
  try {
    const userId = req.jwtDecoded?._id?.toString()
    if (!userId) {
      return next(new ApiError(StatusCodes.UNAUTHORIZED, 'Unauthorized!'))
    }

    let boardId = req.params?.boardId || req.body?.boardId || req.query?.boardId || null
    let cardId = req.params?.cardId || req.body?.cardId || req.body?.currentCardId || req.query?.cardId || null
    let columnId = req.params?.columnId || req.body?.columnId || req.query?.columnId || null

    if (req.params?.id) {
      if (req.baseUrl?.includes('/cards')) {
        cardId = req.params.id
      } else if (req.baseUrl?.includes('/boards')) {
        boardId = req.params.id
      } else if (req.baseUrl?.includes('/columns')) {
        columnId = req.params.id
      }
    }

    // Kiểm tra định dạng ObjectId nếu có giá trị truyền vào để tránh lỗi 500
    if (boardId && !toValidObjectId(boardId)) {
      return next(new ApiError(StatusCodes.BAD_REQUEST, 'boardId không hợp lệ!'))
    }
    if (cardId && !toValidObjectId(cardId)) {
      return next(new ApiError(StatusCodes.BAD_REQUEST, 'cardId không hợp lệ!'))
    }
    if (columnId && !toValidObjectId(columnId)) {
      return next(new ApiError(StatusCodes.BAD_REQUEST, 'columnId không hợp lệ!'))
    }

    let board = null
    let card = null
    let column = null
    const userRoles = new Set()

    // 1. Suy ra boardId từ columnId nếu chưa có
    if (columnId && !boardId) {
      column = await columnModel.findOneById(columnId)
      if (column?.boardId) {
        boardId = column.boardId.toString()
      }
    }

    // 2. Kiểm tra vai trò trên Card (nếu có cardId)
    if (cardId) {
      card = await cardModel.findOneById(cardId)
      if (card) {
        if (card.memberIds?.some(id => id.toString() === userId)) {
          userRoles.add(roles.MEMBER_CARD)
        }
        if (!boardId && card.boardId) {
          boardId = card.boardId.toString()
        }
      }
    }

    // 3. Kiểm tra vai trò trên Board
    if (boardId) {
      board = await boardModel.findOneById(boardId)
    }

    if (board) {
      if (board.ownerIds?.some(id => id.toString() === userId)) {
        userRoles.add(roles.OWNER)
      }
      if (board.memberIds?.some(id => id.toString() === userId)) {
        userRoles.add(roles.MEMBER)
      }
    }

    // Nếu User không giữ bất kỳ vai trò nào (không thuộc Board lẫn Card nào)
    if (userRoles.size === 0) {
      return next(new ApiError(StatusCodes.FORBIDDEN, 'Bạn không phải là thành viên của Board hoặc Thẻ này!'))
    }

    // Nhánh đặc biệt 1: Thành viên Board chỉ được tự tham gia / rời chính mình khỏi thẻ
    // Bắt buộc đúng endpoint PUT /v1/cards/:id và body chỉ chứa duy nhất incomingMemberInfo
    const isCardRootUpdate =
      req.method === 'PUT' &&
      req.baseUrl?.includes('/cards') &&
      Boolean(cardId) &&
      !req.params?.checklistId &&
      !req.params?.labelId &&
      !req.params?.publicId
    if (isCardRootUpdate && req.body?.incomingMemberInfo && userRoles.has(roles.MEMBER) && !userRoles.has(roles.OWNER)) {
      const bodyKeys = Object.keys(req.body)
      const isOnlyMemberToggle = bodyKeys.length === 1 && bodyKeys[0] === 'incomingMemberInfo'
      const targetUserId = req.body.incomingMemberInfo?.userId?.toString()
      if (isOnlyMemberToggle && targetUserId === userId) {
        req.board = board
        req.card = card
        return next()
      }
    }

    const aggregatedPermissions = getAggregatedPermissions(Array.from(userRoles))

    // Nhánh đặc biệt 2: Cho phép thành viên Board kéo thả cột / thẻ trong cùng cột
    // mà không cần full quyền UPDATE_BOARD / UPDATE_COLUMN
    let effectiveRequiredPermissions = requiredPermissions
    const bodyKeys = req.body && typeof req.body === 'object' ? Object.keys(req.body) : []
    if (req.method === 'PUT' && req.baseUrl?.includes('/boards') && bodyKeys.length === 1 && bodyKeys[0] === 'columnOrderIds') {
      effectiveRequiredPermissions = ['move_column']
    } else if (req.method === 'PUT' && req.baseUrl?.includes('/columns') && bodyKeys.length === 1 && bodyKeys[0] === 'cardOrderIds') {
      effectiveRequiredPermissions = ['move_card']
    }

    const hasPermission = effectiveRequiredPermissions.every(perm => aggregatedPermissions.includes(perm))

    if (!hasPermission) {
      return next(new ApiError(StatusCodes.FORBIDDEN, 'Bạn không có quyền thực hiện hành động này!'))
    }

    req.board = board
    req.card = card
    next()
  } catch (error) {
    return next(new ApiError(StatusCodes.INTERNAL_SERVER_ERROR, error.message))
  }
}
