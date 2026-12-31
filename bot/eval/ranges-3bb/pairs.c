// pairs OUT [THREADS]: exact chance to win of every hand class against every other on each of the 1,755 flops. From ../vs-threebet/eq.c, with the classes themselves as ranges.
// OUT: for each flop 4 bytes (three cards, one empty), a u16 with how many of the 22,100 it stands for, then 169 x 169 pairs of u16: chance of the row's hand x 65535, and
// pairs of combos that can meet there x 400.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
typedef unsigned u; typedef unsigned long long U;
static int nr=169; static float R[169][1326]; static int C[1326][2];
static int F[1755][3], N[1755], nf; static double (*E)[169][169],(*W)[169][169];
static int cls(int a,int b){int x=a>>2,y=b>>2;if(x<y){int t=x;x=y;y=t;}return x==y?x*13+y:(a&3)==(b&3)?x*13+y:y*13+x;}
static int st[8192];static unsigned short top5[8192],hi[8192];
static void init(){for(int m=0;m<8192;m++){st[m]=0;for(int h=12;h>=4;h--)if(((m>>(h-4))&31)==31){st[m]=h;break;}if(!st[m]&&(m&0x100f)==0x100f)st[m]=3;int k=0,q=0;for(int r=12;r>=0&&k<5;r--)if(m>>r&1)q|=1<<r,k++;top5[m]=q;hi[m]=m?31-__builtin_clz(m):0;}}
static inline u ev(U h){ // h: 4 suits of 13 bits, 16 apart
 u s0=h&8191,s1=h>>16&8191,s2=h>>32&8191,s3=h>>48&8191,s[4]={s0,s1,s2,s3};
 u any=s0|s1|s2|s3,fl=0;for(int i=0;i<4;i++)if(__builtin_popcount(s[i])>=5)fl=s[i];
 if(fl){if(st[fl])return 8u<<26|st[fl];}
 u two=(s0&s1)|(s0&s2)|(s0&s3)|(s1&s2)|(s1&s3)|(s2&s3);
 u three=(s0&s1&s2)|(s0&s1&s3)|(s0&s2&s3)|(s1&s2&s3),four=s0&s1&s2&s3;
 if(four){u q=hi[four];return 7u<<26|q<<13|hi[any&~(1u<<q)];}
 if(three){u t=hi[three];u p=two&~(1u<<t);if(p)return 6u<<26|t<<13|hi[p];}
 if(fl)return 5u<<26|top5[fl];
 if(st[any])return 4u<<26|st[any];
 if(three){u t=hi[three],r=any&~(1u<<t);u a=hi[r];r&=~(1u<<a);return 3u<<26|t<<13|(1u<<a|1u<<hi[r]);}
 if(two){u a=hi[two],r=two&~(1u<<a);if(r){u b=hi[r];return 2u<<26|(1u<<a|1u<<b)<<13|hi[any&~(1u<<a|1u<<b)];}
  r=any&~(1u<<a);u k=0;for(int i=0;i<3;i++){u x=hi[r];k|=1u<<x;r&=~(1u<<x);}return 1u<<26|a<<13|k;}
 return top5[any];}
typedef struct{u v;int i;}P;static int cmp(const void*a,const void*b){u x=((P*)a)->v,y=((P*)b)->v;return x<y?-1:x>y;}
static int nextf;static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;
static void*run(void*_){
 double (*num)[1326]=malloc(169*1326*8),(*den)[1326]=malloc(169*1326*8);
 for(;;){pthread_mutex_lock(&mu);int f=nextf++;pthread_mutex_unlock(&mu);if(f>=nf)return 0;
 memset(num,0,169*1326*8);memset(den,0,169*1326*8);
 int*b=F[f];U B=0;for(int i=0;i<3;i++)B|=1ULL<<((b[i]>>2)+16*(b[i]&3));
 for(int t=0;t<52;t++){if(t==b[0]||t==b[1]||t==b[2])continue;for(int r=0;r<t;r++){if(r==b[0]||r==b[1]||r==b[2])continue;
  U Z=B|1ULL<<((t>>2)+16*(t&3))|1ULL<<((r>>2)+16*(r&3));P p[1081];int n=0;
  for(int i=0;i<1326;i++){U h=1ULL<<((C[i][0]>>2)+16*(C[i][0]&3))|1ULL<<((C[i][1]>>2)+16*(C[i][1]&3));if(h&Z)continue;p[n].v=ev(h|Z);p[n++].i=i;}
  qsort(p,n,sizeof(P),cmp);
  for(int q=0;q<nr;q++){float*w=R[q];double tot=0,cd[52]={0};for(int k=0;k<n;k++){int i=p[k].i;tot+=w[i];cd[C[i][0]]+=w[i];cd[C[i][1]]+=w[i];}
   double low=0,cl[52]={0};for(int k=0;k<n;){int e=k;double sm=0,cs[52]={0};while(e<n&&p[e].v==p[k].v){int i=p[e].i;sm+=w[i];cs[C[i][0]]+=w[i];cs[C[i][1]]+=w[i];e++;}
    for(int j=k;j<e;j++){int i=p[j].i,x=C[i][0],y=C[i][1];double L=low-cl[x]-cl[y],T=sm-cs[x]-cs[y]+w[i];num[q][i]+=L+T/2;den[q][i]+=tot-cd[x]-cd[y]+w[i];}
    low+=sm;for(int j=k;j<e;j++){int i=p[j].i;cl[C[i][0]]+=w[i];cl[C[i][1]]+=w[i];}k=e;}}
 }}
 // num/den are sums over runouts; the hands an opponent can hold differ by runout only through the turn and river cards.
 for(int q=0;q<nr;q++)for(int i=0;i<1326;i++)if(den[q][i]>0){int c=cls(C[i][0],C[i][1]);E[f][q][c]+=num[q][i];W[f][q][c]+=den[q][i];}
 }}
int main(int c,char**v){init();int k=0;for(int b=0;b<52;b++)for(int a=0;a<b;a++){C[k][0]=a;C[k++][1]=b;}
 E=calloc(1755,sizeof*E);W=calloc(1755,sizeof*W);for(int i=0;i<1326;i++)R[cls(C[i][0],C[i][1])][i]=1;
 // flops up to suits
 for(int x=0;x<52;x++)for(int y=0;y<x;y++)for(int z=0;z<y;z++){int best=1<<30,s[3]={x,y,z},p[4];
  for(int m=0;m<256;m++){p[0]=m&3;p[1]=m>>2&3;p[2]=m>>4&3;p[3]=m>>6;if((1<<p[0]|1<<p[1]|1<<p[2]|1<<p[3])!=15)continue;int t[3];for(int i=0;i<3;i++)t[i]=(s[i]&~3)|p[s[i]&3];
   for(int i=0;i<2;i++)for(int j=i+1;j<3;j++)if(t[i]<t[j]){int o=t[i];t[i]=t[j];t[j]=o;}int q=t[0]*2704+t[1]*52+t[2];if(q<best)best=q;}
  int i;for(i=0;i<nf;i++)if(F[i][0]*2704+F[i][1]*52+F[i][2]==best)break;if(i==nf){F[nf][0]=best/2704;F[nf][1]=best/52%52;F[nf++][2]=best%52;}N[i]++;}
 int nt=c>2?atoi(v[2]):2;pthread_t t[8];for(int i=0;i<nt;i++)pthread_create(t+i,0,run,0);for(int i=0;i<nt;i++)pthread_join(t[i],0);
 // E[f][q][h]: h against q. den counts runouts: 1,176 on a flop, of which two hands leave 990.
 FILE*o=fopen(v[1],"wb");for(int f=0;f<nf;f++){unsigned char b[4]={F[f][0],F[f][1],F[f][2],0};unsigned short n=N[f];fwrite(b,1,4,o);fwrite(&n,2,1,o);
  for(int h=0;h<169;h++)for(int q=0;q<169;q++){double w=W[f][q][h];unsigned short p[2]={w>0?(unsigned short)(E[f][q][h]/w*65535+.5):0,(unsigned short)(w/990*400+.5)};fwrite(p,2,2,o);}}
 fclose(o);fprintf(stderr,"%d flops\n",nf);return 0;}
