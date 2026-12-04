import { createBrowserRouter } from 'react-router-dom'

import { QuizPage } from '@/features/quiz/QuizPage'
import { ConnectionPage } from '@/pages/ConnectionPage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'connect', element: <ConnectionPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/quiz',
    element: <QuizPage />,
  },
])
