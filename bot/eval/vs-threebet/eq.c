// eq OUT RANGES...: exact equity of every hand class against each range on every one of the 1,755 flops (each range: 1326 weights, a line each)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
typedef unsigned u; typedef unsigned long long U;
static int nr; static float R[32][1326]; static int C[1326][2];
static int F[1755][3], N[1755], nf; static double E[1755][32][169], W[1755][32][169];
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
 static __thread double num[32][1326],den[32][1326];
 for(;;){pthread_mutex_lock(&mu);int f=nextf++;pthread_mutex_unlock(&mu);if(f>=nf)return 0;
 memset(num,0,sizeof num);memset(den,0,sizeof den);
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
 nr=c-2;for(int q=0;q<nr;q++){FILE*f=fopen(v[q+2],"r");for(int i=0;i<1326;i++)if(fscanf(f,"%f",&R[q][i])!=1)return 1;fclose(f);}
 // flops up to suits
 for(int x=0;x<52;x++)for(int y=0;y<x;y++)for(int z=0;z<y;z++){int best=1<<30,s[3]={x,y,z},p[4];
  for(int m=0;m<256;m++){p[0]=m&3;p[1]=m>>2&3;p[2]=m>>4&3;p[3]=m>>6;if((1<<p[0]|1<<p[1]|1<<p[2]|1<<p[3])!=15)continue;int t[3];for(int i=0;i<3;i++)t[i]=(s[i]&~3)|p[s[i]&3];
   for(int i=0;i<2;i++)for(int j=i+1;j<3;j++)if(t[i]<t[j]){int o=t[i];t[i]=t[j];t[j]=o;}int q=t[0]*2704+t[1]*52+t[2];if(q<best)best=q;}
  int i;for(i=0;i<nf;i++)if(F[i][0]*2704+F[i][1]*52+F[i][2]==best)break;if(i==nf){F[nf][0]=best/2704;F[nf][1]=best/52%52;F[nf++][2]=best%52;}N[i]++;}
 pthread_t t[2];for(int i=0;i<2;i++)pthread_create(t+i,0,run,0);for(int i=0;i<2;i++)pthread_join(t[i],0);
 FILE*o=fopen(v[1],"w");for(int f=0;f<nf;f++)for(int q=0;q<nr;q++){fprintf(o,"%d %d %d %d %d",F[f][0],F[f][1],F[f][2],N[f],q);for(int h=0;h<169;h++)fprintf(o," %.5f %.4g",W[f][q][h]>0?E[f][q][h]/W[f][q][h]:0,W[f][q][h]);fputc('\n',o);}fclose(o);
 fprintf(stderr,"%d flops\n",nf);return 0;}
