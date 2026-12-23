/* eslint-disable no-useless-catch */
import {
  StatusCodes
} from 'http-status-codes'
import ApiError from '../utils/ApiError'
import {
  slugify
} from '../utils/formatter'
import {
  boardModel
} from '~/models/boardModel'
import {
  cardModel
} from '~/models/cardModel'
import {
  columnModel
} from '~/models/columnModel'
import {
  cloneDeep
} from 'lodash'
import {
  DEFAULT_ITEM_PERPAGE,
  DEFAULT_PAGE
} from '~/utils/constants'
import { redisHelper } from '~/helpers/redisHelper'
import { CloudinaryProvider } from '~/providers/CloudinaryProvider'
import { automationService } from '~/services/automationService'
const dragTimers = new Map()
const createNew = async (userId, reqBody) => {
  // eslint-disable-next-line no-useless-catch
  try {

    const newBoard = {
      ...reqBody,
      slug: slugify(reqBody.title),
    }
    const createdBoard = await boardModel.createNew(userId, newBoard)

    const getNewBoard = await boardModel.findOneById(createdBoard.insertedId)
    if (getNewBoard) {
      await redisHelper.delByPattern('boards:*')
      await redisHelper.del('boards')
    }
    return getNewBoard
  } catch (error) {
    throw error
  }
}
const getDetails = async (userId, boardId) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const key = `board:${boardId}`
    const cacheBoarad = await redisHelper.get(key)
    if (cacheBoarad) {
      return cacheBoarad
    }
    const board = await boardModel.getDetails(userId, boardId)
    if (!board) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Board Not Found')
    }


    const resBoard = cloneDeep(board) // clone board
    resBoard?.columns?.forEach(column => {
      column.cards = resBoard?.cards.filter(card => {
        return card.columnId?.toString() === column._id?.toString()
      })
    })
    delete resBoard?.cards
    await redisHelper.set(key, resBoard)
    return resBoard || {}

  } catch (error) {
    throw error
  }
}
const updateBoard = async (boardId, reqBody, boardCoverFile) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const updateData = {
      ...reqBody,
      updatedAt: Date.now()
    }
    let updateBoard = {}
    if (boardCoverFile) {
      const uploadResult = await CloudinaryProvider.streamUpload(boardCoverFile.buffer, 'board-covers')
      updateBoard = await boardModel.updateBoard(boardId, {
        cover: uploadResult.secure_url
      })

    }
    updateBoard = await boardModel.updateBoard(boardId, updateData)

    // Xóa cache chi tiết Board và danh sách Boards để cập nhật dữ liệu mới nhất (ví dụ: isFavorite, title...)
    await redisHelper.delByPattern('boards:*')

    return updateBoard
  } catch (error) {
    throw error
  }
}
const persistMovingCardToMongoDB = async (dragData) => {
  const {
    boardId,
    currentCardId,
    prevColumnId,
    prevCardOrderIds,
    nextColumnId,
    nextCardOrderIds
  } = dragData

  // Chạy song song các lệnh ghi DB độc lập để giảm tối đa độ trễ kéo thả
  const [, , movedCard] = await Promise.all([
    columnModel.updatedColumn(prevColumnId, { cardOrderIds: prevCardOrderIds }),
    columnModel.updatedColumn(nextColumnId, { cardOrderIds: nextCardOrderIds }),
    cardModel.updatedCard(currentCardId, { columnId: nextColumnId })
  ])

  let automationResult = { applied: false }
  if (prevColumnId?.toString() !== nextColumnId?.toString()) {
    const [prevCol, nextCol] = await Promise.all([
      columnModel.findOneById(prevColumnId),
      columnModel.findOneById(nextColumnId)
    ])
    const [, autoRes] = await Promise.all([
      cardModel.appendActivity(currentCardId, {
        type: 'CARD_MOVED_COLUMN',
        message: `Đã chuyển thẻ từ cột "${prevCol?.title || ''}" sang "${nextCol?.title || ''}"`,
        userDisplayName: dragData?.actorName || 'Thành viên'
      }),
      automationService.onCardMovedToColumn(boardId, currentCardId, nextColumnId, {
        card: movedCard,
        nextCol
      })
    ])
    automationResult = autoRes || { applied: false }
  }

  await Promise.all([
    redisHelper.del(`card:${currentCardId}`),
    redisHelper.del(`board:${boardId}`),
    redisHelper.del(`drag:${boardId}`)
  ])

  const latestCard = automationResult.card || movedCard || await cardModel.findOneById(currentCardId)
  return {
    updateResult: 'Successfully',
    automation: automationResult.applied ? { applied: true, ruleName: automationResult.rule?.name || '' } : { applied: false },
    card: latestCard || null
  }
}

const movingCard = async (reqBody) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const { boardId, prevColumnId, nextColumnId } = reqBody
    // Chặn vượt giới hạn 10 thẻ/cột khi chuyển sang cột khác
    if (prevColumnId?.toString() !== nextColumnId?.toString()) {
      const targetCount = await cardModel.countActiveByColumnId?.(nextColumnId)
      if (typeof targetCount === 'number' && targetCount >= 10) {
        throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Cột đích đã đạt tối đa 10 thẻ!')
      }
    }
    // Hủy timer cũ nếu còn sót lại
    if (dragTimers.has(boardId)) {
      clearTimeout(dragTimers.get(boardId))
      dragTimers.delete(boardId)
    }

    // Lưu trực tiếp vào DB & thực thi tự động hóa đồng bộ để FE nhận kết quả thật ngay lập tức
    return await persistMovingCardToMongoDB(reqBody)
  } catch (error) {
    throw error
  }
}
const filterCards = (cards, filters) => {
  const search = String(filters.search || '').trim().toLowerCase()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return cards.filter(card => {
    const searchableText = `${card.title || ''} ${card.description || ''}`.toLowerCase()
    if (search && !searchableText.includes(search)) return false
    if (filters.memberId && filters.memberId !== 'all' && !card.memberIds?.some(memberId => memberId.toString() === filters.memberId)) return false
    if (filters.labelId && filters.labelId !== 'all' && !card.labels?.some(label => label._id.toString() === filters.labelId && label.isActive !== false)) return false
    if (filters.priority && filters.priority !== 'all' && card.priority !== filters.priority) return false

    const dueDate = card.dueDate ? new Date(card.dueDate) : null
    const dueDay = dueDate ? new Date(dueDate) : null
    if (dueDay) dueDay.setHours(0, 0, 0, 0)
    if (filters.dueDate === 'none' && dueDate) return false
    if (filters.dueDate === 'overdue' && (!dueDay || dueDay >= today)) return false
    if (filters.dueDate === 'today' && (!dueDay || dueDay.getTime() !== today.getTime())) return false
    if (filters.dueDate === 'next7') {
      const nextWeek = new Date(today)
      nextWeek.setDate(nextWeek.getDate() + 7)
      if (!dueDay || dueDay < today || dueDay > nextWeek) return false
    }

    const checklists = card.checkList || []
    const checklistItems = checklists.flatMap(checklist => checklist.subItems || [])
    const isChecklistComplete = checklistItems.length > 0 && checklistItems.every(item => item.isSuccess)
    if (filters.checklist === 'with' && checklists.length === 0) return false
    if (filters.checklist === 'without' && checklists.length > 0) return false
    if (filters.checklist === 'completed' && !isChecklistComplete) return false
    if (filters.checklist === 'incomplete' && (checklistItems.length === 0 || isChecklistComplete)) return false

    const hasAttachments = (card.attachments || []).length > 0
    if (filters.attachments === 'with' && !hasAttachments) return false
    if (filters.attachments === 'without' && hasAttachments) return false
    return true
  })
}

const getFilteredDetails = async (userId, boardId, filters) => {
  const board = await getDetails(userId, boardId)
  const filteredBoard = cloneDeep(board)
  filteredBoard.columns = filteredBoard.columns.map(column => {
    const cards = filterCards(column.cards || [], filters)
    return {
      ...column,
      cards,
      cardOrderIds: column.cardOrderIds.filter(cardId => cards.some(card => card._id.toString() === cardId.toString()))
    }
  })
  return filteredBoard
}

const getBoards = async (userID, page, itemperpage, queryFilter) => {
  // eslint-disable-next-line no-useless-catch
  try {
    if (!page) page = DEFAULT_PAGE
    if (!itemperpage) itemperpage = DEFAULT_ITEM_PERPAGE

    // Tạo key unique duy nhất theo từng User, Page và Từ khóa tìm kiếm (Query)
    const key = `boards:${userID}:p${page}:l${itemperpage}:q${JSON.stringify(queryFilter || {})}`
    const cacheAllBoards = await redisHelper.get(key)
    if (cacheAllBoards) {
      return cacheAllBoards
    }

    const results = await boardModel.getBoards(userID, parseInt(page, 10), parseInt(itemperpage, 10), queryFilter)
    await redisHelper.set(key, results)
    return results
  } catch (error) {
    throw error
  }
}
const deleteBoard = async (boardId) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const board = await boardModel.findOneById(boardId)
    if (!board) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Board Not Found')
    }
    const deleteBoard = await boardModel.deleteBoard(boardId)
    await redisHelper.delByPattern('boards:*')
    await redisHelper.del('boards')
    return deleteBoard
  } catch (error) {
    throw error
  }
}
const archiveBoard = async (boardId) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const board = await boardModel.findOneById(boardId)
    if (!board) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Board Not Found')
    }
    const dataUpdate = {
      _destroy: true,
      deletedAt: Date.now(),
      updatedAt: Date.now()
    }
    const archiveBoard = await boardModel.archiveBoard(boardId, dataUpdate)
    await redisHelper.delByPattern('boards:*')
    await redisHelper.del('boards')
    return archiveBoard
  } catch (error) {
    throw error
  }
}
const undoBoard = async (boardId) => {
  // eslint-disable-next-line no-useless-catch
  try {
    const board = await boardModel.findOneById(boardId)
    if (!board) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Board Not Found')
    }
    const dataUpdate = {
      _destroy: false,
      deletedAt: null,
      updatedAt: Date.now()
    }
    const undoBoard = await boardModel.undoBoard(boardId, dataUpdate)
    await redisHelper.delByPattern('boards:*')
    await redisHelper.del('boards')
    return undoBoard
  } catch (error) {
    throw error
  }
}
export const boardService = {
  createNew,
  getDetails,
  getFilteredDetails,
  updateBoard,
  movingCard,
  getBoards,
  deleteBoard,
  archiveBoard,
  undoBoard
}