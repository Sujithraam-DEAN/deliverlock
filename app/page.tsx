import { redirect } from 'next/navigation';

export default function HomePage() {
  // Directly navigate to dashboard to access the main upload & preview features without login barrier
  redirect('/dashboard');
}
