// University configuration for multi-university support

export interface University {
  id: string
  name: string
  shortName: string
  color: string
}

export const universities: University[] = [
  {
    id: 'stanford',
    name: 'Stanford University',
    shortName: 'Stanford',
    color: '#8C1515',
  },
  {
    id: 'mit',
    name: 'Massachusetts Institute of Technology',
    shortName: 'MIT',
    color: '#A31F34',
  },
  {
    id: 'harvard',
    name: 'Harvard University',
    shortName: 'Harvard',
    color: '#A51C30',
  },
  {
    id: 'berkeley',
    name: 'UC Berkeley',
    shortName: 'Berkeley',
    color: '#003262',
  },
]

export function getUniversityById(id: string): University | undefined {
  return universities.find(u => u.id === id)
}

export function getAllUniversities(): University[] {
  return universities
}

// This can be expanded to fetch from an API or database
export async function fetchUniversities(): Promise<University[]> {
  // In a real app, this would fetch from your backend
  return universities
}

