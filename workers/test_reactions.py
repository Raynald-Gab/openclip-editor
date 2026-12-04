"""Face reaction scoring on synthetic readings (no model or video needed). Run: python -m unittest workers.test_reactions"""
import unittest
from workers import reactions as R

def read(cx=.5,size=.4,**e):return {'expr':{k:e.get(k,.05) for k in R.LABELS},'center':(cx,.5),'size':size}

class Score(unittest.TestCase):
    def test_reactions_are_measured_against_the_streamers_own_resting_face(self):
        # A naturally smiley streamer (laughing .3 all the time) gives no reaction until something rises above it.
        reads=[read(laughing=.3) for _ in range(20)]+[read(laughing=.3,shocked=.9)]+[read(laughing=.3) for _ in range(5)]
        s=R.score(reads,[k*.25 for k in range(len(reads))])
        self.assertEqual(max(x['score'] for x in s[:20]),0)
        self.assertEqual(s[20]['label'],'shocked');self.assertGreaterEqual(s[20]['score'],1.5)
    def test_a_head_jolt_counts_only_between_close_samples(self):
        reads=[read() for _ in range(10)]+[read(cx=.75)]
        close=R.score(reads,[k*.25 for k in range(11)]);far=R.score(reads,[k*5.0 for k in range(11)])
        self.assertEqual(close[-1]['label'],'moving');self.assertGreater(close[-1]['score'],1)
        self.assertEqual(far[-1]['score'],0,'keyframes seconds apart show a new pose, not a jolt')
    def test_missing_faces_and_peaks(self):
        self.assertEqual(R.score([None,None],[0,1]),[])
        samples=[{'t':t,'score':v,'label':'shocked'} for t,v in [(1,2.0),(2,2.5),(9,1.5),(20,.5)]]
        self.assertEqual([p['t'] for p in R.peaks(samples)],[2,9])
    def test_per_second_arrays_cover_the_gaps_up_to_six_seconds(self):
        face,labels=R.per_second([{'t':2,'score':2,'label':'laughing'},{'t':20,'score':1,'label':''}],24)
        self.assertEqual(face[2:8],[2]*6);self.assertEqual(face[8],0);self.assertEqual(labels[3],'laughing');self.assertEqual(face[21],1)

if __name__=='__main__':unittest.main()
